; Boot, frame loop, NMI, input and room loading.
.include "bitmaker.inc"

.segment "HEADER"
    .byte "NES", $1a
    .byte 8                     ; 8 x 16 KB PRG ROM
    .byte 0                     ; CHR RAM
    .byte $10, $00              ; mapper 1 (MMC1)
    .res 8, 0

; MMC1 can power on with any PRG bank at $C000, so each bank ends with a stub that resets the
; mapper (which maps the last bank to $C000) and carries its own copy of the vectors.
.macro BANK_STUB name
    .segment name
    .local entry
entry:
    sei
    ldx #$ff
    txs
    stx $8000
    jmp reset
    .addr nmi, entry, irq
.endmacro

BANK_STUB "STUB0"
BANK_STUB "STUB1"
BANK_STUB "STUB2"
BANK_STUB "STUB3"
BANK_STUB "STUB4"
BANK_STUB "STUB5"
BANK_STUB "STUB6"
BANK_STUB "STUB7"

.segment "ZEROPAGE"
acc:            .res 2
tmp:            .res 2
self:           .res 1
other:          .res 1
pad:            .res 1
pad_pressed:    .res 1
pad_released:   .res 1
pad_previous:   .res 1
room_next:      .res 1
frame_count:    .res 1
frame_ready:    .res 1          ; set by the main loop, cleared by NMI
ppu_mask:       .res 1
jptr:           .res 2
map_ptr:        .res 2          ; the current room's block map
load_ptr:       .res 2          ; room loading only; survives create events
row_offset:     .res 1

.globalzp map_ptr
.global dispatch
.global run_alarms, run_step, run_motion, run_collisions, run_animation, draw_sprites

.segment "CODE"

; Writes A to an MMC1 register, one bit at a time.
.macro MMC1_WRITE register
    .repeat 4
    sta register
    lsr a
    .endrepeat
    sta register
.endmacro

reset:
    cld
    ldx #$40
    stx $4017                   ; no APU frame interrupts
    ldx #0
    stx PPU_CTRL
    stx PPU_MASK
    stx $4010
    bit PPU_STATUS
:   bit PPU_STATUS
    bpl :-
    txa
:   sta $0000,x
    sta $0100,x
    sta $0200,x
    sta $0300,x
    sta $0400,x
    sta $0500,x
    sta $0600,x
    sta $0700,x
    inx
    bne :-
:   bit PPU_STATUS
    bpl :-

    lda #%01110                 ; vertical mirroring, last PRG bank fixed, 8 KB CHR
    MMC1_WRITE $8000
    lda #0
    MMC1_WRITE $a000
    lda #0                      ; data bank at $8000, PRG RAM enabled
    MMC1_WRITE $e000

    jsr upload_tiles
    jsr game_init
    lda #<start_room
    jsr load_room
    jmp first_frame             ; nothing has been drawn yet, so do not wait

main:
    jsr wait_frame
    lda room_next
    cmp #NO_ROOM
    beq :+
    jsr load_room
:
first_frame:
    inc frame_count
    jsr read_pad
    jsr run_alarms
    jsr run_step
    jsr run_motion
    jsr run_collisions
    jsr run_animation
    jsr draw_sprites
    jmp main

; Hands the finished frame to NMI and waits until it is on screen.
wait_frame:
    lda #1
    sta frame_ready
:   lda frame_ready
    bne :-
    rts

nmi:
    pha
    lda frame_ready
    beq @done                   ; the game is still working: repeat the last frame
    lda #0
    sta OAM_ADDR
    lda #>oam
    sta OAM_DMA
    bit PPU_STATUS
    lda #0
    sta PPU_SCROLL
    sta PPU_SCROLL
    lda #%10001000
    sta PPU_CTRL
    lda ppu_mask
    sta PPU_MASK
    lda #0
    sta frame_ready
@done:
    pla
irq:
    rti

upload_tiles:
    lda #<chr_data
    sta load_ptr
    lda #>chr_data
    sta load_ptr+1
    lda #0
    sta PPU_ADDR
    sta PPU_ADDR
    ldx #32
    ldy #0
:   lda (load_ptr),y
    sta PPU_DATA
    iny
    bne :-
    inc load_ptr+1
    dex
    bne :-
    rts

; Bits: A B select start up down left right (bit 7 to bit 0).
read_pad:
    lda pad
    sta pad_previous
    lda #1
    sta JOY1
    sta pad                     ; the 1 falls out after eight reads
    lsr a
    sta JOY1
:   lda JOY1
    lsr a
    rol pad
    bcc :-
    lda pad_previous
    eor #$ff
    and pad
    sta pad_pressed
    lda pad
    eor #$ff
    and pad_previous
    sta pad_released
    rts

; A = room index. Room data: 240 block numbers, 64 attribute bytes, then instances
; (type, x lo, x hi, y lo, y hi) ending with type 0.
load_room:
    tax
    lda #0
    sta PPU_CTRL
    sta PPU_MASK
    lda room_lo,x
    sta map_ptr
    lda room_hi,x
    sta map_ptr+1
    lda #NO_ROOM
    sta room_next

    bit PPU_STATUS
    lda #$20
    sta PPU_ADDR
    lda #$00
    sta PPU_ADDR
    sta row_offset
@row:
    ldy row_offset
@top:
    lda (map_ptr),y
    tax
    lda block_tl,x
    sta PPU_DATA
    lda block_tr,x
    sta PPU_DATA
    iny
    tya
    and #$0f
    bne @top
    ldy row_offset
@bottom:
    lda (map_ptr),y
    tax
    lda block_bl,x
    sta PPU_DATA
    lda block_br,x
    sta PPU_DATA
    iny
    tya
    and #$0f
    bne @bottom
    lda row_offset
    clc
    adc #16
    sta row_offset
    cmp #240
    bne @row

    lda map_ptr
    clc
    adc #240
    sta load_ptr
    lda map_ptr+1
    adc #0
    sta load_ptr+1
    ldy #0
:   lda (load_ptr),y
    sta PPU_DATA
    iny
    cpy #64
    bne :-

    lda #$3f
    sta PPU_ADDR
    lda #$00
    sta PPU_ADDR
    ldy #0
:   lda palette_data,y
    sta PPU_DATA
    iny
    cpy #32
    bne :-

    ldx #MAX_INSTANCES-1
    lda #0
:   sta i_type,x
    dex
    bpl :-

    lda #64
@spawn:
    clc
    adc load_ptr
    sta load_ptr
    bcc :+
    inc load_ptr+1
:   ldy #0
    lda (load_ptr),y
    beq @finish
    sta arg_type
    iny
    lda (load_ptr),y
    sta px
    iny
    lda (load_ptr),y
    sta px+1
    iny
    lda (load_ptr),y
    sta py
    iny
    lda (load_ptr),y
    sta py+1
    jsr instance_create
    lda #5
    bne @spawn

@finish:
    lda #%00011110
    sta ppu_mask                ; NMI turns the picture on with the first finished frame
    bit PPU_STATUS
    lda #%10001000
    sta PPU_CTRL
    rts

.segment "OAM"
.global oam
oam:            .res 256
