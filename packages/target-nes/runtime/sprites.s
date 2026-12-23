; Animation and sprite drawing.
.include "bitmaker.inc"
.global oam

.segment "ZEROPAGE"
oam_start:      .res 1          ; rotates so that crowded scanlines flicker instead of vanishing
oam_index:      .res 1
oam_left:       .res 1
tile:           .res 1
attributes:     .res 1
rows:           .res 1
cols:           .res 1
cols_left:      .res 1
draw_x:         .res 2
draw_y:         .res 2

.segment "CODE"

.global run_animation
.proc run_animation
    ldx #0
loop:
    ldy i_type,x
    beq next
    lda obj_sprite,y
    beq next
    tay
    lda spr_duration,y
    beq clamp
    inc i_image_timer,x
    lda i_image_timer,x
    cmp spr_duration,y
    bcc clamp
    lda #0
    sta i_image_timer,x
    inc i_image,x
clamp:
    lda i_image,x
    cmp spr_frames,y
    bcc next
    lda #0
    sta i_image,x
next:
    inx
    cpx #MAX_INSTANCES
    bne loop
    rts
.endproc

.global draw_sprites
.proc draw_sprites
    ldx #0
    lda #$ff                    ; below the screen
:   sta oam,x
    inx
    inx
    inx
    inx
    bne :-
    lda oam_start
    clc
    adc #17*4
    sta oam_start
    sta oam_index
    lda #64
    sta oam_left
loop:
    ldy i_type,x
    beq next
    lda obj_sprite,y
    beq next
    tay
    stx self
    jsr draw_one
    ldx self
next:
    inx
    cpx #MAX_INSTANCES
    bne loop
    rts
.endproc

; X = instance, Y = sprite.
.proc draw_one
    lda spr_cols,y
    sta cols
    lda spr_rows,y
    sta rows
    lda spr_palette,y
    sta attributes
    lda i_image,x
    sta cols_left               ; borrowed as the multiply counter
    lda spr_base,y
    clc
:   dec cols_left
    bmi :+
    adc spr_frame_tiles,y       ; tile numbers never pass 255, so carry stays clear
    bcc :-
:   sta tile
    lda i_y_lo,x
    clc                         ; subtracts one more: sprites appear one line below their Y value
    sbc cam_y
    sta draw_y
    lda i_y_hi,x
    sbc cam_y+1
    sta draw_y+1
row:
    ldx self
    lda i_x_lo,x
    sec
    sbc cam_x
    sta draw_x
    lda i_x_hi,x
    sbc cam_x+1
    sta draw_x+1
    lda cols
    sta cols_left
column:
    lda draw_x+1
    ora draw_y+1
    bne hidden
    lda draw_y
    cmp #239
    bcs hidden
    lda oam_left
    beq done
    dec oam_left
    ldx oam_index
    lda draw_y
    sta oam,x
    lda tile
    sta oam+1,x
    lda attributes
    sta oam+2,x
    lda draw_x
    sta oam+3,x
    inx
    inx
    inx
    inx
    stx oam_index
hidden:
    inc tile
    lda draw_x
    clc
    adc #8
    sta draw_x
    bcc :+
    inc draw_x+1
:   dec cols_left
    bne column
    lda draw_y
    clc
    adc #8
    sta draw_y
    bcc :+
    inc draw_y+1
:   dec rows
    bne row
done:
    rts
.endproc
