; Animation and sprite drawing.
.include "bitmaker.inc"
.global oam

.segment "ZEROPAGE"
oam_start:      .res 1          ; rotates so that crowded scanlines flicker instead of vanishing
oam_index:      .res 1
oam_left:       .res 1
oam_first:      .res 1          ; where instances start, after the status display
tiles:          .res 2          ; the tile numbers of the image, row by row
row_first:      .res 1          ; place in `tiles` of the row's leftmost tile on screen
row_step:       .res 1          ; from one row to the next: cols, or less than 0 when mirrored
tile_step:      .res 1          ; from one column to the next: 1, or -1 when mirrored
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
.ifdef STATUS
    jsr copy_status
.endif
    lda oam_start
    clc
    adc #17*4
    cmp oam_first
    bcs :+
    lda oam_first
:   sta oam_start
    sta oam_index
    lda #0                      ; 64 sprites, less the ones used already
    sec
    sbc oam_first
    lsr a
    lsr a
    bne :+
    lda #64
:   sta oam_left
    ldx #0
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

.ifdef STATUS
; Copies the status display to the first sprites, which are drawn in front and never flicker.
.proc copy_status
    ldy status_end
.ifdef MESSAGES
    lda box_open
    beq :+
    ; An event is waiting for a message, so part of this frame's list may still be last frame's.
    cpy status_shown
    bcs :++
    ldy status_shown
    bcc :++
:   sty status_shown
:
.endif
    sty oam_first
    ldx #0
loop:
    cpx oam_first
    beq done
    lda status,x
.ifdef MESSAGES
    ldy box_open
    beq :+
    sec
    sbc box_clip
    cmp #71
    lda status,x
    bcs :+
    lda #$ff
:
.endif
    sta oam,x
    lda status+1,x
    sta oam+1,x
    lda status+2,x
    sta oam+2,x
    lda status+3,x
    sta oam+3,x
    inx
    inx
    inx
    inx
    bne loop
done:
    rts
.endproc
.endif

; X = instance, Y = sprite.
.proc draw_one
    lda spr_cols,y
    sta cols
    sta row_step
    lda spr_rows,y
    sta rows
    lda spr_palette,y
    sta attributes
    lda spr_tiles_hi,y
    sta tiles+1
    lda i_image,x
    sta cols_left               ; borrowed as the multiply counter
    lda spr_tiles_lo,y
    clc
:   dec cols_left
    bmi :+
    adc spr_frame_tiles,y
    bcc :-
    inc tiles+1
    clc
    bcc :-
:   sta tiles
    lda #0
    sta row_first
    lda #1
    sta tile_step
    lda i_flip_x,x
    beq :+
    lda #$40
    ora attributes
    sta attributes
    ldx cols                    ; start at the last column
    dex
    stx row_first
    lda #<-1
    sta tile_step
    ldx self
:   lda i_flip_y,x
    beq :+
    lda #$80
    ora attributes
    sta attributes
    lda row_first               ; start at the last row
    clc
    adc spr_frame_tiles,y
    sec
    sbc cols
    sta row_first
    lda #0
    sec
    sbc cols
    sta row_step
:   lda i_y_lo,x
    clc                         ; subtracts one more: sprites appear one line below their Y value
    sbc cam_y
    sta draw_y
    lda i_y_hi,x
    sbc cam_y+1
    sta draw_y+1
row:
    lda draw_y+1
    bne next_row
    lda draw_y
    cmp #239
    bcs next_row
.ifdef MESSAGES
    ldx box_open
    beq :+
    sec
    sbc box_clip                ; hidden in the 71 places that touch the 64 lines of the box
    cmp #71
    bcc next_row
:
.endif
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
    ldy row_first
column:
    lda draw_x+1
    bne hidden
.ifdef BLANKS
    lda (tiles),y
    beq hidden                  ; tile 0 is the blank one in games that have any
.endif
    lda oam_left
    beq done
    dec oam_left
    ldx oam_index
    lda draw_y
    sta oam,x
    lda (tiles),y
    sta oam+1,x
    lda attributes
    sta oam+2,x
    lda draw_x
    sta oam+3,x
    inx
    inx
    inx
    inx
    bne :+
    ldx oam_first
:   stx oam_index
hidden:
    dec cols_left
    beq next_row
    tya
    clc
    adc tile_step
    tay
    lda draw_x
    clc
    adc #8
    sta draw_x
    bcc column
    inc draw_x+1
    jmp column
next_row:
    dec rows
    beq done
    lda row_first
    clc
    adc row_step
    sta row_first
    lda draw_y
    clc
    adc #8
    sta draw_y
    bcc :+
    inc draw_y+1
:   jmp row
done:
    rts
.endproc
