; Message boxes. See docs/specs/text-and-saves.md.
;
; The rows of the room map under the box are swapped for copies in PRG RAM that hold the box's blocks, so
; the code that draws the map also draws the box, and takes it away again.
.include "bitmaker.inc"
.globalzp ptr_a, ptr_b, q_row, q_col, q_hi, q_tmp, q_slot
.global queue_row, locate_row, first_column, draw_sprites, wait_frame, read_pad
.global box_block, message_glyphs, glyph_more, glyph_chosen

BOX_ROWS   = 4                  ; in blocks
BOX_COLS   = 14
AT_TOP     = 1                  ; blocks from the top of the screen
AT_BOTTOM  = 10
TEXT_LEFT  = 2                  ; tiles from the left of the box
LAST_LINE  = 5                  ; tiles from the top of the box; text is on lines 1, 3 and 5
MORE_LINE  = 6
MORE_COL   = 23
NO_COL     = 6

; Codes in text; must match CODES in src/text.ts.
FIRST_GLYPH = 4
SPACE       = 11                ; its place in GLYPHS in src/font.ts

PAD_A      = %10000000
PAD_B      = %01000000
PAD_SIDES  = %00000011

.segment "ZEROPAGE"
text_bank:      .res 1
box_open:       .res 1
box_clip:       .res 1          ; first OAM y that would touch the box
box_row:        .res 1          ; top left of the box, in map blocks
box_col:        .res 1
text_col:       .res 1          ; in tiles
text_line:      .res 1

.segment "WRAM"
box_rows:       .res BOX_ROWS * 256
kept_lo:        .res BOX_ROWS   ; the real rows of the map
kept_hi:        .res BOX_ROWS
box_index:      .res 1
caller:         .res 1
asking:         .res 1
answer:         .res 1          ; 1 = yes

.segment "RODATA"
row_blocks:     .byte 0, 3, 3, 6

.segment "CODE"

; Shows the text at text_ptr in bank text_bank and returns when the box has closed. message_ask returns
; carry set for yes. Both keep X, self and other.
.proc message_ask
    lda #1
    bne message
.endproc

.proc message_show
    lda #0
.endproc                        ; falls through

.proc message
    sta asking
    stx caller
    lda self
    pha
    lda other
    pha
    lda prg_bank
    pha
    jsr map_room
    lda #0
    sta vram_end                ; last frame's writes are done
    sta vram_buf
    jsr place_box
    jsr make_rows
    lda #1
    sta box_open
page:
    jsr draw_rows
    lda #0
    sta text_col
    lda #1
    sta text_line
next:
    jsr read_text
    cmp #FIRST_GLYPH
    bcs glyph
    tax
    beq end
    dex
    beq new_line
    dex
    beq new_page
    jsr show_number
    jmp typed
new_line:
    lda #0
    sta text_col
    inc text_line
    inc text_line
    bne next
new_page:
    jsr wait_a
    jmp page
glyph:
    sbc #FIRST_GLYPH            ; carry is set
    jsr put_glyph
typed:
    lda pad
    and #PAD_A | PAD_B
    bne :+
    jsr message_frame
:   jsr message_frame
    jmp next
end:
    lda asking
    beq :+
    jsr choose
    jmp close
:   jsr wait_a
close:
    ldx #BOX_ROWS-1
restore:
    txa
    clc
    adc box_row
    tay
    lda kept_lo,x
    sta row_lo,y
    lda kept_hi,x
    sta row_hi,y
    dex
    bpl restore
    jsr draw_rows
    lda #0
    sta box_open
    sta pad_pressed             ; the press that closed the box is used up
    sta pad_released
    pla
    jsr map_bank
    pla
    sta other
    pla
    sta self
    ldx caller
    lda answer
    lsr a
    rts
.endproc

; Puts the box at the end of the screen that is away from instance X.
.proc place_box
    ldy #AT_BOTTOM
    sec
    lda i_y_lo,x
    sbc cam_y
    cmp #120
    bcc :+
    ldy #AT_TOP
:   sty box_row
    lda cam_y
    and #$0f
    clc
    adc #8
    sta q_tmp
    tya
    asl a
    asl a
    asl a
    asl a
    sec
    sbc q_tmp
    sta box_clip
    lda cam_y+1
    asl a
    asl a
    asl a
    asl a
    sta q_tmp
    lda cam_y
    lsr a
    lsr a
    lsr a
    lsr a
    ora q_tmp
    clc
    adc box_row
    sta box_row
    jsr first_column
    inc q_col
    lda q_col
    sta box_col
    rts
.endproc

; Copies the part of the map around the box and puts the box's blocks in it.
.proc make_rows
    ldx #0
row:
    stx box_index
    txa
    clc
    adc box_row
    tay
    lda row_lo,y
    sta ptr_a
    sta kept_lo,x
    lda row_hi,y
    sta ptr_a+1
    sta kept_hi,x
    lda #<box_rows
    sta ptr_b
    sta row_lo,y
    txa
    clc
    adc #>box_rows
    sta ptr_b+1
    sta row_hi,y
    ldy box_col
    dey
    tya
    and #$fe                    ; colours are read in pairs of columns
    tay
    ldx #18
:   lda (ptr_a),y
    sta (ptr_b),y
    iny
    beq :+
    dex
    bne :-
:   ldx box_index
    lda #<box_block
    clc
    adc row_blocks,x
    ldy box_col
    sta (ptr_b),y
    adc #1                      ; there are at most 256 blocks, so carry stays clear
    ldx #BOX_COLS-2
:   iny
    sta (ptr_b),y
    dex
    bne :-
    adc #1
    iny
    sta (ptr_b),y
    ldx box_index
    inx
    cpx #BOX_ROWS
    bne row
    rts
.endproc

; Draws the rows of the map where the box is, one per frame.
.proc draw_rows
    lda #0
    sta box_index
:   lda box_index
    clc
    adc box_row
    jsr queue_row
    jsr message_frame
    inc box_index
    lda box_index
    cmp #BOX_ROWS
    bne :-
    rts
.endproc

; Shows one frame of a paused game and reads the controller.
.proc message_frame
    ldx vram_end
    lda #0
    sta vram_buf,x
    jsr draw_sprites
    jsr wait_frame
    lda #0
    sta vram_end
    sta vram_buf
    inc frame_count
    jmp read_pad
.endproc

; A = next byte of the text. Uses Y.
.proc read_text
    lda prg_bank
    pha
    lda text_bank
    sta prg_bank
    MAIN_MMC1_WRITE $e000
    ldy #0
    lda (text_ptr),y
    tay
    pla
    sta prg_bank
    MAIN_MMC1_WRITE $e000
    inc text_ptr
    bne :+
    inc text_ptr+1
:   tya
    rts
.endproc

.proc show_number
    jsr read_text
    sta ptr_a
    jsr read_text
    sta ptr_a+1
    jsr read_text
    sta ptr_b
    jsr read_text
    sta ptr_b+1
    jsr read_text               ; bit 0: two bytes. Bit 1: the variable belongs to the instance
    pha
    ldy #0
    and #2
    beq :+
    ldy caller
:   lda (ptr_a),y
    sta acc
    lda #0
    sta acc+1
    pla
    lsr a
    bcc :+
    lda (ptr_b),y
    sta acc+1
:   jsr to_digits
    stx box_index
    ldy #0
:   tya
    pha
    lda digits,y
    jsr put_glyph
    pla
    tay
    iny
    cpy box_index
    bne :-
    rts
.endproc

; Queues character A at the cursor and moves on.
.proc put_glyph
    tax
    lda message_glyphs,x
    pha
    lda text_line
    lsr a
    clc
    adc box_row
    sta q_row
    jsr locate_row
    ldx vram_end
    lda #%10001000              ; PPU_CTRL: NMI on, sprites at $1000, step 1
    sta vram_buf,x
    lda box_col
    asl a
    clc
    adc text_col
    clc
    adc #TEXT_LEFT
    sta q_tmp                   ; map column in tiles; only its place in 64 matters
    and #$20
    lsr a
    lsr a
    lsr a
    ora q_hi
    sta q_hi
    lda q_slot
    lsr a
    lsr a
    ora q_hi
    sta vram_buf+1,x
    lda q_tmp
    and #$1f
    sta q_tmp
    lda text_line
    and #1
    beq :+
    lda #$20
:   ora q_tmp
    sta q_tmp
    lda q_slot
    and #3
    lsr a
    ror a
    ror a                       ; times 64
    ora q_tmp
    sta vram_buf+2,x
    lda #1
    sta vram_buf+3,x
    pla
    sta vram_buf+4,x
    txa
    clc
    adc #5
    sta vram_end
    inc text_col
    rts
.endproc

; Blinks an arrow until A is pressed.
.proc wait_a
    lda #MORE_LINE
    sta text_line
:   lda #MORE_COL
    sta text_col
    ldx #SPACE
    lda frame_count
    and #16
    bne :+
    ldx #<glyph_more
:   txa
    jsr put_glyph
    jsr message_frame
    lda pad_pressed
    and #PAD_A
    beq :--
    rts
.endproc

.proc choose
    lda #1
    sta answer
    lda #LAST_LINE
    sta text_line
loop:
    lda #0
    sta text_col
    lda answer
    jsr cursor
    lda #NO_COL
    sta text_col
    lda answer
    eor #1
    jsr cursor
    jsr message_frame
    lda pad_pressed
    asl a
    bcs done                    ; A
    bmi no                      ; B
    lda pad_pressed
    and #PAD_SIDES
    beq loop
    lda answer
    eor #1
    sta answer
    jmp loop
no:
    lda #0
    sta answer
done:
    rts
cursor:                         ; A = 1 when chosen
    lsr a
    lda #SPACE
    bcc :+
    lda #<glyph_chosen
:   jmp put_glyph
.endproc
