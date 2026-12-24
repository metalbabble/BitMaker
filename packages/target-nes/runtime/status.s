; The status display: characters and sprites at fixed places on the screen, for one frame.
.include "bitmaker.inc"
.global status_glyphs, status_palette

.segment "WRAM"
status:         .res MAX_STATUS * 4 ; in the form of OAM, copied by draw_sprites

.segment "ZEROPAGE"
status_end:     .res 1          ; bytes used in `status` this frame
status_shown:   .res 1          ; and in the last whole frame
st_columns:     .res 1
st_rows:        .res 1
st_left:        .res 1
st_x:           .res 1

.segment "CODE"

; Adds tile A with attributes Y at px, py. Nothing happens when the list is full. Uses A, X and Y.
.proc add_tile
    ldx status_end
    cpx #MAX_STATUS * 4
    bcs full
    sta status+1,x
    tya
    sta status+2,x
    lda px
    sta status+3,x
    ldy py
    dey                         ; sprites appear one line below their y
    tya
    sta status,x
    txa
    clc
    adc #4
    sta status_end
full:
    rts
.endproc

; Draws character number A and moves right. Carry set at the edge of the screen.
.proc add_glyph
    cmp #11                     ; a space
    beq :+
    tax
    lda status_glyphs,x
    ldy #<status_palette
    jsr add_tile
:   lda px
    clc
    adc #8
    sta px
    rts
.endproc

; Draws the text at text_ptr, at px, py. Keeps X.
.proc draw_text
    lda px+1
    ora py+1
    bne off_screen
    txa
    pha
    ldy #0
:   lda (text_ptr),y
    beq done
    sec
    sbc #4                      ; FIRST_GLYPH
    sty st_left
    jsr add_glyph
    bcs done
    ldy st_left
    iny
    bne :-
done:
    pla
    tax
off_screen:
    rts
.endproc

; Draws the signed number in acc at px, py. Keeps X.
.proc draw_number
    lda px+1
    ora py+1
    bne off_screen
    txa
    pha
    jsr to_digits
    stx st_columns
    ldx #0
:   stx st_left
    lda digits,x
    jsr add_glyph
    bcs done
    ldx st_left
    inx
    cpx st_columns
    bne :-
done:
    pla
    tax
off_screen:
    rts
.endproc

; Draws image acc of sprite Y at px, py. Keeps X. Uses tmp.
.proc draw_sprite
    lda px+1
    ora py+1
    bne off_screen
    lda acc
    cmp spr_frames,y
    bcs off_screen              ; there is no such image
    txa
    pha
    lda spr_palette,y
    pha
    lda spr_cols,y
    sta st_columns
    lda spr_rows,y
    sta st_rows
    ldx acc
    lda spr_tiles_hi,y
    sta tmp+1
    lda spr_tiles_lo,y
    clc
:   dex
    bmi :+
    adc spr_frame_tiles,y
    bcc :-
    inc tmp+1
    clc
    bcc :-
:   sta tmp                     ; the tile numbers of the image
    lda #0
    sta acc                     ; place in them
    pla
    sta acc+1
    lda px
    sta st_x
row:
    lda st_x
    sta px
    lda st_columns
    sta st_left
column:
    ldy acc
    lda (tmp),y
.ifdef BLANKS
    beq :+
.endif
    ldy acc+1
    jsr add_tile
:   inc acc
    lda px
    clc
    adc #8
    sta px
    bcs clipped
next:
    dec st_left
    bne column
    lda py
    clc
    adc #8
    sta py
    dec st_rows
    bne row
    pla
    tax
off_screen:
    rts
clipped:                        ; skip the rest of the row
    lda acc
    clc
    adc st_left
    sbc #0                      ; carry is clear: one less, as this tile is counted already
    sta acc
    lda #1
    sta st_left
    bne next
.endproc
