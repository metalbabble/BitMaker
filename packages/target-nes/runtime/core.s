; Boot, frame loop, NMI and input.
.include "bitmaker.inc"

.segment "HEADER"
    .byte "NES", $1a
    .byte 8                     ; 8 x 16 KB PRG ROM
    .byte 0                     ; CHR RAM
.ifdef SAVES
    .byte $12, $00              ; mapper 1 (MMC1) with a battery
.else
    .byte $10, $00              ; mapper 1 (MMC1)
.endif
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
locals:         .res MAX_LOCALS * 2
self:           .res 1
other:          .res 1
pad:            .res 1
pad_pressed:    .res 1
pad_released:   .res 1
pad_previous:   .res 1
room_now:       .res 1
room_next:      .res 1
frame_count:    .res 1
frame_ready:    .res 1          ; set by the main loop, cleared by NMI
ppu_mask:       .res 1
jptr:           .res 2
prg_bank:       .res 1
mapper_busy:    .res 1          ; not zero while the main loop is writing to the mapper
song_current:   .res 1          ; number of the song last started, from 1, or 0
song_request:   .res 1          ; 0, a song number from 1, or SONG_STOP
sound_request:  .res SOUND_CHANNELS ; per channel: 0 or an effect number from 1

.globalzp ptr_a
.global dispatch
.global run_alarms, run_step, run_motion, run_collisions, run_animation, draw_sprites
.ifdef SOUND
.global sound_init, sound_frame
.endif
.global load_room, run_camera, stream_instances, flush_vram

.segment "CODE"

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

    lda #%01110                 ; last PRG bank fixed, 8 KB CHR; load_room sets the mirroring
    MMC1_WRITE $8000
    lda #0
    MMC1_WRITE $a000
    lda #0                      ; tile graphics at $8000, PRG RAM enabled
    MMC1_WRITE $e000

    jsr upload_tiles
.ifdef SOUND
    lda #SOUND_BANK
    MMC1_WRITE $e000
    jsr sound_init              ; load_room maps the right bank afterwards
.endif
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
.ifdef STATUS
    lda #0
    sta status_end
.endif
    jsr read_pad
    jsr run_alarms
    jsr run_step
    jsr map_room                ; events may have left another bank in place
    jsr run_motion
    jsr run_collisions
    jsr map_room
    jsr run_animation
    jsr run_camera
    jsr stream_instances
    jsr draw_sprites
    jmp main

.global wait_frame, read_pad
; Hands the finished frame to NMI and waits until it is on screen.
wait_frame:
    lda #1
    sta frame_ready
:   lda frame_ready
    bne :-
    rts

nmi:
    pha
    txa
    pha
    tya
    pha
    lda frame_ready
    beq @sound                  ; the game is still working: repeat the last frame
    lda #0
    sta OAM_ADDR
    lda #>oam
    sta OAM_DMA
    bit PPU_STATUS
    jsr flush_vram
    lda scroll_x
    sta PPU_SCROLL
    lda scroll_y
    sta PPU_SCROLL
    lda ppu_ctrl
    sta PPU_CTRL
    lda ppu_mask
    sta PPU_MASK
    lda #0
    sta frame_ready
@sound:                         ; after the video writes, which must finish in vertical blank
.ifdef SOUND
    lda mapper_busy
    bne @done                   ; caught mid-switch: the music waits one frame
    lda #SOUND_BANK
    MMC1_WRITE $e000
    jsr sound_frame
    lda prg_bank
    MMC1_WRITE $e000
.endif
@done:
    pla
    tay
    pla
    tax
    pla
irq:
    rti

; NMI puts prg_bank back after playing sound, so it must change before the mapper does.
.proc map_bank
    cmp prg_bank
    beq :+
    sta prg_bank
    MAIN_MMC1_WRITE $e000
:   rts
.endproc

.proc map_room
    ldy room_now
    lda room_bank,y
    jmp map_bank
.endproc

; Rooms often ask for the song that is already playing, so that must not restart it.
music_play:
    cmp song_current
    beq :+
    sta song_current
    sta song_request
:   rts

music_stop:
    lda #0
    sta song_current
    lda #SONG_STOP
    sta song_request
    rts

upload_tiles:
    lda #<chr_data
    sta ptr_a
    lda #>chr_data
    sta ptr_a+1
    lda #0
    sta PPU_ADDR
    sta PPU_ADDR
    ldx #32
    ldy #0
:   lda (ptr_a),y
    sta PPU_DATA
    iny
    bne :-
    inc ptr_a+1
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
.ifdef MATH
    jmp random_stir
.else
    rts
.endif

.segment "OAM"
.global oam
oam:            .res 256
