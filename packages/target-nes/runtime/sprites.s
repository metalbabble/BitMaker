; Animation and sprite drawing.
.include "bitmaker.inc"
.global oam

.segment "ZEROPAGE"
oam_start:      .res 1          ; rotates so that crowded scanlines flicker instead of vanishing
oam_index:      .res 1
oam_left:       .res 1
oam_first:      .res 1          ; where instances start, after the status display
tile:           .res 1
tile_step:      .res 1          ; from one column to the next: 1, or -1 when mirrored
tile_skip:      .res 1          ; added after each row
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
    lda #1
    sta tile_step
    lda #0
    sta tile_skip
    lda i_flip_x,x
    beq :+
    lda #$40
    ora attributes
    sta attributes
    clc                         ; start at the last column
    lda tile
    adc cols
    sec
    sbc #1
    sta tile
    lda #<-1
    sta tile_step
    lda cols
    asl a
    sta tile_skip
:   lda i_flip_y,x
    beq :+
    lda #$80
    ora attributes
    sta attributes
    lda tile                    ; start at the last row
    clc
    adc spr_frame_tiles,y
    sec
    sbc cols
    sta tile
    lda tile_skip
    sec
    sbc cols
    sec
    sbc cols
    sta tile_skip
:   lda i_y_lo,x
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
.ifdef MESSAGES
    ldx box_open
    beq :+
    sec
    sbc box_clip                ; hidden in the 71 places that touch the 64 lines of the box
    cmp #71
    bcc hidden
:
.endif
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
    bne :+
    ldx oam_first
:   stx oam_index
hidden:
    lda tile
    clc
    adc tile_step
    sta tile
    lda draw_x
    clc
    adc #8
    sta draw_x
    bcc :+
    inc draw_x+1
:   dec cols_left
    bne column
    lda tile
    clc
    adc tile_skip
    sta tile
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
