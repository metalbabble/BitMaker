; Instance slots, event dispatch, motion, collisions and arithmetic.
.include "bitmaker.inc"
.globalzp ptr_a

.segment "BSS"
i_type:         .res MAX_INSTANCES      ; 0 = free, else object number + 1
i_x_sub:        .res MAX_INSTANCES
i_x_lo:         .res MAX_INSTANCES
i_x_hi:         .res MAX_INSTANCES
i_y_sub:        .res MAX_INSTANCES
i_y_lo:         .res MAX_INSTANCES
i_y_hi:         .res MAX_INSTANCES
i_hspeed_lo:    .res MAX_INSTANCES
i_hspeed_hi:    .res MAX_INSTANCES
i_vspeed_lo:    .res MAX_INSTANCES
i_vspeed_hi:    .res MAX_INSTANCES
i_flip_x:       .res MAX_INSTANCES
i_flip_y:       .res MAX_INSTANCES
i_image:        .res MAX_INSTANCES
i_image_timer:  .res MAX_INSTANCES
i_alarm0:       .res MAX_INSTANCES
i_alarm1:       .res MAX_INSTANCES
i_grid:         .res MAX_INSTANCES
i_source:       .res MAX_INSTANCES
i_facing:       .res MAX_INSTANCES
i_user:         .res MAX_INSTANCES * USER_BYTES

.segment "WRAM"
type_count:     .res 256        ; instances of each type; load_room clears the ones in use

.segment "ZEROPAGE"
px:             .res 2
py:             .res 2
arg_type:       .res 1
t0:             .res 1
t1:             .res 1
old_edge:       .res 1
pair:           .res 1
pair_a:         .res 1
pair_b:         .res 1
left_b:         .res 1          ; instances of B still to look at, or more after an event has run
step_index:     .res 1

.segment "CODE"

; Calls jptr, which is in bank A. Leaves that bank mapped. Keeps X.
.proc call_banked
    cmp #FIXED_BANK
    beq :+
    jsr map_bank
:   jmp (jptr)
.endproc

; Calls script Y and puts the caller's bank back. Keeps X.
.proc call_script
    lda prg_bank
    pha
    lda script_lo,y
    sta jptr
    lda script_hi,y
    sta jptr+1
    lda script_bank,y
    jsr call_banked
    pla
    jmp map_bank
.endproc

; For events, which may run with their own bank in place of the room's. Keeps X.
.proc tile_solid
    ldy room_now
    lda room_bank,y
    cmp prg_bank
    bne :+
    jmp solid_at
:
    ldy prg_bank
    sty t0
    tay
    lda t0
    pha
    tya
    jsr map_bank
    jsr solid_at
    lda #0
    rol a
    sta t0
    pla
    jsr map_bank
    lsr t0
    rts
.endproc

; Runs the event for instance X from a table of handlers indexed by type; a high byte of 0 means there is
; none. The event's bank stays mapped. Keeps X.
.macro DISPATCH table_lo, table_hi
    .local none
    ldy i_type,x
    lda table_hi,y
    beq none
    sta jptr+1
    lda table_lo,y
    sta jptr
    stx self
    lda obj_bank,y
    jsr call_banked
    ldx self
none:
.endmacro

; Does nothing when every slot is in use. Otherwise uses up arg_source.
.proc instance_create
    ldx #0
find:
    lda i_type,x
    beq found
    inx
    cpx #MAX_INSTANCES
    bne find
    ldx self
    rts
found:
    ldy arg_type
    tya
    sta i_type,x
    lda type_count,y
    clc
    adc #1
    sta type_count,y
    lda px
    sta i_x_lo,x
    lda px+1
    sta i_x_hi,x
    lda py
    sta i_y_lo,x
    lda py+1
    sta i_y_hi,x
    lda #0
    sta i_x_sub,x
    sta i_y_sub,x
    sta i_hspeed_lo,x
    sta i_hspeed_hi,x
    sta i_vspeed_lo,x
    sta i_vspeed_hi,x
    sta i_flip_x,x
    sta i_flip_y,x
    sta i_image,x
    sta i_image_timer,x
    sta i_alarm0,x
    sta i_alarm1,x
    sta i_grid,x
    lda #3                      ; down
    sta i_facing,x
    lda arg_source
    sta i_source,x
    lda #0
    sta arg_source              ; anything the create event creates was not placed
    lda self
    pha
    lda other
    pha
    lda prg_bank
    pha
    DISPATCH evt_create_lo, evt_create_hi
    pla
    jsr map_bank
    pla
    sta other
    pla
    sta self
    tax
    rts
.endproc

.macro RUN_ALARM timer, table_lo, table_hi
    .local skip
    lda i_type,x
    beq skip
    lda timer,x
    beq skip
    dec timer,x
    bne skip
    DISPATCH table_lo, table_hi
skip:
.endmacro

.global run_alarms
.proc run_alarms
    ldx #0
loop:
    RUN_ALARM i_alarm0, evt_alarm0_lo, evt_alarm0_hi
    RUN_ALARM i_alarm1, evt_alarm1_lo, evt_alarm1_hi
    inx
    cpx #MAX_INSTANCES
    bne loop
    rts
.endproc

.global run_step
.proc run_step
    ldx #0
loop:
    lda i_type,x
    beq next
    DISPATCH evt_step_lo, evt_step_hi
next:
    inx
    cpx #MAX_INSTANCES
    bne loop
    rts
.endproc

; Moves one axis by its speed. When the leading edge of an object that stops at solid blocks enters
; a new block, both of its corners are checked; on a hit the object is placed against the block and
; that axis stops. The compiler limits such objects to 16x16 pixels, so corners are enough.
; `at` and `across` are px and py, or the other way round for the vertical axis.
.macro MOVE_AXIS sub, lo, hi, speed_lo, speed_hi, far, at, across, across_lo, across_hi, across_far
    .local backward, crossed, hit, hit_backward, stop, done
    lda speed_lo,x
    ora speed_hi,x
    jeq done
    lda lo,x
    sta old_edge
    ldy #0
    lda speed_hi,x
    bpl :+
    dey
:   sty t0                      ; sign extension
    clc
    lda sub,x
    adc speed_lo,x
    sta sub,x
    lda lo,x
    adc speed_hi,x
    sta lo,x
    lda hi,x
    adc t0
    sta hi,x
    ldy i_type,x
    lda obj_flags,y
    lsr a                       ; OBJ_TILE_COLLISION
    jcc done
    lda speed_hi,x
    bmi backward
    lda lo,x
    clc
    adc far,y
    sta at
    lda hi,x
    adc #0
    sta at+1
    lda old_edge
    clc
    adc far,y
    jmp crossed
backward:
    lda lo,x
    sta at
    lda hi,x
    sta at+1
    lda old_edge
crossed:
    eor at
    and #$f0
    jeq done                    ; still in the same block
    lda across_lo,x
    sta across
    lda across_hi,x
    sta across+1
    jsr solid_at
    bcs hit
    ldy i_type,x
    lda across_lo,x
    adc across_far,y            ; carry is clear here
    sta across
    lda across_hi,x
    adc #0
    sta across+1
    lda across
    eor across_lo,x
    and #$f0
    beq done                    ; both corners are in the block just checked
    jsr solid_at
    bcc done
hit:
    lda speed_hi,x
    bmi hit_backward
    ldy i_type,x
    lda at
    and #$f0
    clc                         ; subtracts one more: the pixel before the block
    sbc far,y
    sta lo,x
    lda at+1
    sbc #0
    sta hi,x
    jmp stop
hit_backward:
    lda at
    ora #$0f
    clc
    adc #1
    sta lo,x
    lda at+1
    adc #0
    sta hi,x
stop:
    lda #0
    sta sub,x
    sta speed_lo,x
    sta speed_hi,x
    sta i_grid,x
done:
.endmacro

.global run_motion
.proc run_motion
    ldx #0
loop:
    lda i_type,x
    jeq next
    MOVE_AXIS i_x_sub, i_x_lo, i_x_hi, i_hspeed_lo, i_hspeed_hi, obj_right, px, py, i_y_lo, i_y_hi, obj_bottom
    MOVE_AXIS i_y_sub, i_y_lo, i_y_hi, i_vspeed_lo, i_vspeed_hi, obj_bottom, py, px, i_x_lo, i_x_hi, obj_right
    lda i_grid,x
    beq next
    dec i_grid,x
    bne next
    lda #0
    sta i_hspeed_lo,x
    sta i_hspeed_hi,x
    sta i_vspeed_lo,x
    sta i_vspeed_hi,x
next:
    inx
    cpx #MAX_INSTANCES
    beq done
    jmp loop
done:
    rts
.endproc

; Starts a one-block step by setting the speed for as many frames as it takes. Keeps X.
.proc grid_move
    lda i_grid,x
    bne busy
    sty step_index
    lda grid_facing,y
    sta i_facing,x
    jsr block_ahead
    ldy #MAX_INSTANCES-1
someone:
    lda #OBJ_BLOCKS_STEPS
    jsr is_there
    bcs busy                    ; someone is in the way
    dey
    bpl someone
    ldy step_index
    lda #0
    sta i_hspeed_lo,x
    sta i_vspeed_lo,x
    sta i_x_sub,x
    sta i_y_sub,x
    lda grid_hspeed,y
    sta i_hspeed_hi,x
    lda grid_vspeed,y
    sta i_vspeed_hi,x
    lda grid_frames,y
    sta i_grid,x
busy:
    rts
.endproc

; px, py = the middle of the block instance X faces. Keeps X.
.proc block_ahead
    ldy i_facing,x
    lda i_x_lo,x
    clc
    adc ahead_x_lo,y
    sta px
    lda i_x_hi,x
    adc ahead_x_hi,y
    sta px+1
    lda i_y_lo,x
    clc
    adc ahead_y_lo,y
    sta py
    lda i_y_hi,x
    adc ahead_y_hi,y
    sta py+1
    rts
.endproc

; Carry set if instance Y, not X itself, has a flag in A set and covers px, py. Keeps X and Y.
.proc is_there
    sta t1
    stx t0
    cpy t0
    beq no
    lda i_type,y
    beq no
    tax
    lda obj_flags,x
    and t1
    beq no
    sec
    lda px
    sbc i_x_lo,y
    sta t1
    lda px+1
    sbc i_x_hi,y
    bne no
    lda t1
    cmp obj_w,x
    bcs no
    sec
    lda py
    sbc i_y_lo,y
    sta t1
    lda py+1
    sbc i_y_hi,y
    bne no
    lda t1
    cmp obj_h,x
    bcs no
    ldx t0
    sec
    rts
no:
    ldx t0
    clc
    rts
.endproc

; Runs the interact event of the instance that instance X faces. Nothing happens during a grid step.
; Keeps X, self and other.
.proc interact
    lda i_grid,x
    bne nobody
    jsr block_ahead
    ldy #0
find:
    lda #OBJ_INTERACT
    jsr is_there
    bcs found
    iny
    cpy #MAX_INSTANCES
    bne find
nobody:
    rts
found:
    lda self
    pha
    lda other
    pha
    txa
    pha
    lda prg_bank
    pha
    tya
    tax
    DISPATCH evt_interact_lo, evt_interact_hi
    pla
    jsr map_bank
    pla
    tax
    pla
    sta other
    pla
    sta self
    rts
.endproc

.segment "RODATA"
; By direction: left, right, up, down.
ahead_x_lo:     .byte <(8-16), 8+16, 8, 8
ahead_x_hi:     .byte >(8-16), 0, 0, 0
ahead_y_lo:     .byte 8, 8, <(8-16), 8+16
ahead_y_hi:     .byte 0, 0, >(8-16), 0
grid_facing:    .byte 0, 0, 0,  1, 1, 1,  2, 2, 2,  3, 3, 3
grid_hspeed:    .byte <-1, <-2, <-4,  1, 2, 4,  0, 0, 0,  0, 0, 0
grid_vspeed:    .byte 0, 0, 0,  0, 0, 0,  <-1, <-2, <-4,  1, 2, 4
grid_frames:    .byte 16, 8, 4,  16, 8, 4,  16, 8, 4,  16, 8, 4
.segment "CODE"

; Points outside the room are not solid. Keeps X.
.proc solid_at
    lda px+1
    cmp #16
    bcs outside
    asl a
    asl a
    asl a
    asl a
    sta t0
    lda px
    lsr a
    lsr a
    lsr a
    lsr a
    ora t0
    cmp room_w_last
    beq :+
    bcs outside
:   sta t1
    lda py+1
    cmp #16
    bcs outside
    asl a
    asl a
    asl a
    asl a
    sta t0
    lda py
    lsr a
    lsr a
    lsr a
    lsr a
    ora t0
    cmp room_h_last
    beq :+
    bcs outside
:   tay
    lda row_lo,y
    sta ptr_a
    lda row_hi,y
    sta ptr_a+1
    ldy t1
    lda (ptr_a),y
    tay
    lda block_solid,y
    lsr a
    rts
outside:
    clc
    rts
.endproc

; For each collision event: every instance of A against every instance of B. Most events of a large game are
; for objects that are not here, so those must cost next to nothing.
.global run_collisions
.proc run_collisions
    lda #0
    sta pair
next_pair:
    ldy pair
    lda col_a,y
    bne :+
    rts
:   tax
    lda type_count,x
    beq absent
    stx pair_a
    lda col_b,y
    tax
    lda type_count,x
    beq absent
    stx pair_b
    ldx #0
loop_a:
    lda i_type,x
    cmp pair_a
    bne next_a
    stx self
    ldy pair_b
    lda type_count,y
    sta left_b
    ldy #0
loop_b:
    lda i_type,y
    cmp pair_b
    bne next_b
    cpy self
    beq looked
    sty other
    jsr overlapping
    bcc no_hit
    ldy pair
    lda col_lo,y
    sta jptr
    lda col_hi,y
    sta jptr+1
    ldy pair_a
    lda obj_bank,y
    jsr call_banked
    ldx self
    lda i_type,x
    cmp pair_a
    bne next_a                  ; self was destroyed
    lda #0                      ; the event may have made more: look at every slot
    sta left_b
no_hit:
    ldy other
looked:
    dec left_b
    beq next_a                  ; that was the last one
next_b:
    iny
    cpy #MAX_INSTANCES
    bne loop_b
next_a:
    inx
    cpx #MAX_INSTANCES
    bne loop_a
absent:
    inc pair
    jmp next_pair
.endproc

; One axis of the box test between self (X) and other (Y); branches to `miss` if apart.
.macro AXIS_OVERLAP lo, hi, size, miss
    .local negative, hit
    sec
    lda lo,x
    sbc lo,y
    sta t0
    lda hi,x
    sbc hi,y
    bmi negative
    bne miss
    lda i_type,y
    tay
    lda t0
    cmp size,y
    bcs miss
    bcc hit
negative:
    sta t1
    lda #0
    sec
    sbc t0
    sta t0
    lda #0
    sbc t1
    bne miss
    ldy i_type,x
    lda t0
    cmp size,y
    bcs miss
hit:
.endmacro

; Carry set if the sprite boxes of self and other overlap. Keeps X.
.proc overlapping
    AXIS_OVERLAP i_x_lo, i_x_hi, obj_w, miss
    ldy other
    AXIS_OVERLAP i_y_lo, i_y_hi, obj_h, miss
    sec
    rts
miss:
    clc
    rts
.endproc

.proc mul16
    lda #0
    sta t0
    sta t1
    ldy #16
loop:
    lsr tmp+1
    ror tmp
    bcc :+
    clc
    lda t0
    adc acc
    sta t0
    lda t1
    adc acc+1
    sta t1
:   asl acc
    rol acc+1
    dey
    bne loop
    lda t0
    sta acc
    lda t1
    sta acc+1
    rts
.endproc
