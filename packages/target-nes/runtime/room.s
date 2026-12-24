; Room loading, and creating and removing placed instances as the camera moves.
.include "bitmaker.inc"
.globalzp ptr_a, ptr_b
.global camera_target, queue_column, queue_row, flush_vram, set_scroll

; Instances load within these distances of the screen, in blocks. Sprites are placed by their
; top-left corner and are up to 4 blocks wide, so more room is needed on the left and top.
LOAD_BEFORE = 5
LOAD_COLS   = 19
LOAD_ROWS   = 18
SCAN_COUNT  = 64                ; placed instances looked at each frame

; What has become of a placed instance.
WAITING  = 0                    ; loads when it comes near the screen
UNLOADED = 1                    ; removed far from its place, which must leave the screen first
ACTIVE   = 2
DESTROYED = 3                   ; gone until the room is loaded again

.segment "WRAM"
row_lo:         .res 241        ; address of each row of the room map; the last row is there twice
row_hi:         .res 241
src_type:       .res MAX_PLACED
src_x_lo:       .res MAX_PLACED
src_x_hi:       .res MAX_PLACED
src_y_lo:       .res MAX_PLACED
src_y_hi:       .res MAX_PLACED
src_col:        .res MAX_PLACED
src_row:        .res MAX_PLACED
src_state:      .res MAX_PLACED

.segment "ZEROPAGE"
ptr_a:          .res 2          ; general pointers for the main loop, never kept across calls
ptr_b:          .res 2
load_ptr:       .res 2
room_w_last:    .res 1          ; size in blocks, less one
room_h_last:    .res 1
arg_source:     .res 1          ; placed instance number + 1 for instance_create, or 0
src_count:      .res 1
src_next:       .res 1
src_index:      .res 1
src_left:       .res 1
near_left:      .res 1
near_right:     .res 1
near_top:       .res 1
near_bottom:    .res 1

.segment "RODATA"
; MMC1 control: last PRG bank fixed, 8 KB CHR, and mirroring by camera kind.
mirroring:      .byte %01110, %01110, %01111, %01110

.segment "CODE"

; Copies one byte per placed instance.
.macro COPY_LIST target
    .local done
    ldy #0
:   cpy src_count
    beq done
    lda (load_ptr),y
    sta target,y
    iny
    bne :-
done:
    tya
    jsr advance
.endmacro

.proc advance                   ; load_ptr += A
    clc
    adc load_ptr
    sta load_ptr
    bcc :+
    inc load_ptr+1
:   rts
.endproc

; A = value / 16 for a 16-bit value
.macro TO_BLOCK lo, hi
    lda hi
    asl a
    asl a
    asl a
    asl a
    sta src_left
    lda lo
    lsr a
    lsr a
    lsr a
    lsr a
    ora src_left
.endmacro

; target = (last - screen) * 16
.macro CAMERA_LIMIT last, screen, target
    lda last
    sec
    sbc #screen
    pha
    asl a
    asl a
    asl a
    asl a
    sta target
    pla
    lsr a
    lsr a
    lsr a
    lsr a
    sta target+1
.endmacro

; A = room number. The format is written by codegen.ts.
.global load_room
.proc load_room
    tax
    sta room_now
    lda #%10001000              ; NMI stays on so the music does. It leaves the PPU alone, as
    sta PPU_CTRL                ; frame_ready is 0
    lda #0
    sta PPU_MASK
    lda #NO_ROOM
    sta room_next
    lda room_bank,x             ; stays in place until the next room loads
    sta prg_bank
    MAIN_MMC1_WRITE $e000
    lda room_lo,x
    sta load_ptr
    lda room_hi,x
    sta load_ptr+1
    ldy #0
    lda (load_ptr),y
    sta room_w_last
    iny
    lda (load_ptr),y
    sta room_h_last
    iny
    lda (load_ptr),y
    sta cam_kind
    iny
    lda (load_ptr),y
    sta follow_type
    iny
    lda (load_ptr),y
    sta src_count
    lda #5
    jsr advance

    ldy cam_kind
    lda mirroring,y
    MAIN_MMC1_WRITE $8000

    ldx #0
rows:
    lda load_ptr
    sta row_lo,x
    sta row_lo+1,x
    lda load_ptr+1
    sta row_hi,x
    sta row_hi+1,x
    sec
    lda load_ptr
    adc room_w_last
    sta load_ptr
    bcc :+
    inc load_ptr+1
:   inx
    beq rows_done
    cpx room_h_last
    bcc rows
    beq rows
rows_done:

    COPY_LIST src_type
    COPY_LIST src_x_lo
    COPY_LIST src_x_hi
    COPY_LIST src_y_lo
    COPY_LIST src_y_hi
    ldy #0
places:
    cpy src_count
    beq places_done
    TO_BLOCK {src_x_lo,y}, {src_x_hi,y}
    sta src_col,y
    TO_BLOCK {src_y_lo,y}, {src_y_hi,y}
    sta src_row,y
    lda #WAITING
    sta src_state,y
    iny
    bne places
places_done:

    CAMERA_LIMIT room_w_last, 15, cam_max_x
    CAMERA_LIMIT room_h_last, 14, cam_max_y
    ldx #120                    ; centre of a 16-pixel object
    lda cam_kind
    cmp #CAMERA_GRID
    bne :+
    ldx #112                    ; the nearest whole block
:   stx cam_offset_x

    ldx #MAX_INSTANCES-1
    lda #0
:   sta i_type,x
    dex
    bpl :-
    inx                         ; 0
:   sta type_count,x
    inx
    cpx #<type_total            ; 0 when there are 255 objects, and then X comes round to it
    bne :-
    sta cam_x
    sta cam_x+1
    sta cam_y
    sta cam_y+1
    sta cam_slot
    sta arg_source
    sta src_next

    ; The followed instance is always first in the list. Create it, then point the camera at it.
    lda src_count
    beq spawned
    lda follow_type
    beq spawn_rest
    cmp src_type
    bne spawn_rest
    ldy #0
    jsr spawn
    jsr camera_target
    lda cam_to_x
    ldy cam_to_y
    ldx cam_kind
    cpx #CAMERA_GRID
    bne :+
    and #$f0
    pha
    tya
    and #$f0
    tay
    pla
:   sta cam_x
    sty cam_y
    lda cam_to_x+1
    sta cam_x+1
    lda cam_to_y+1
    sta cam_y+1
spawn_rest:
    jsr find_near
    ldy #0
spawn_next:
    lda src_state,y
    bne spawn_skip
    lda cam_kind
    beq spawn_this              ; CAMERA_FIXED: everything loads
    lda src_type,y
    tax
    lda obj_sprite,x
    beq spawn_this              ; objects without a sprite always load
    jsr is_near
    bcc spawn_skip
spawn_this:
    jsr spawn
    ldy src_index
spawn_skip:
    iny
    cpy src_count
    bne spawn_next
spawned:

    lda #$3f
    ldx #0
    bit PPU_STATUS
    sta PPU_ADDR
    stx PPU_ADDR
:   lda palette_data,x
    sta PPU_DATA
    inx
    cpx #32
    bne :-

    lda cam_kind
    cmp #CAMERA_VERTICAL
    beq draw_rows
    TO_BLOCK cam_x, cam_x+1
    sta src_index
    ldx #17
draw_column:
    lda room_w_last
    cmp src_index
    bcc drawn
    stx src_left
    lda src_index
    jsr queue_column
    jsr flush_now
    inc src_index
    beq drawn                   ; column 255 was the last
    ldx src_left
    dex
    bne draw_column
    beq drawn
draw_rows:
    TO_BLOCK cam_y, cam_y+1
    sta src_index
    ldx #16
draw_row:
    lda room_h_last
    cmp src_index
    bcc drawn
    stx src_left
    lda #0
    sta vram_end
    lda src_index
    jsr queue_row
    jsr flush_now
    inc src_index
    ldx src_left
    dex
    bne draw_row
drawn:
    lda #0
    sta vram_buf
    jsr set_scroll
    lda #%00011110
    sta ppu_mask                ; NMI turns the picture on with the first finished frame
    bit PPU_STATUS
    lda #%10001000
    sta PPU_CTRL
    rts
.endproc

.proc flush_now
    ldx vram_end
    lda #0
    sta vram_buf,x
    jmp flush_vram
.endproc

; Creates placed instance Y. Leaves Y in src_index.
.proc spawn
    sty src_index
    lda src_type,y
    sta arg_type
    lda src_x_lo,y
    sta px
    lda src_x_hi,y
    sta px+1
    lda src_y_lo,y
    sta py
    lda src_y_hi,y
    sta py+1
    lda #ACTIVE                 ; before the create event, which may destroy it
    sta src_state,y
    iny
    sty arg_source
    jsr instance_create
    lda arg_source
    beq :+
    ldy src_index               ; every slot is in use: try again later
    lda #WAITING
    sta src_state,y
    sta arg_source
:   rts
.endproc

; Works out which blocks count as near the screen.
.proc find_near
    TO_BLOCK cam_x, cam_x+1
    tax
    sec
    sbc #LOAD_BEFORE
    bcs :+
    lda #0
:   sta near_left
    txa
    clc
    adc #LOAD_COLS
    bcc :+
    lda #255
:   sta near_right
    TO_BLOCK cam_y, cam_y+1
    tax
    sec
    sbc #LOAD_BEFORE
    bcs :+
    lda #0
:   sta near_top
    txa
    clc
    adc #LOAD_ROWS
    sta near_bottom             ; at most 243
    rts
.endproc

; Carry set if the starting place of instance Y is near the screen.
.proc is_near
    lda src_col,y
    cmp near_left
    bcc done
    lda near_right
    cmp src_col,y
    bcc done
    lda src_row,y
    cmp near_top
    bcc done
    lda near_bottom
    cmp src_row,y
done:
    rts
.endproc

; Loads instances that came near the screen and removes ones that are far from it.
.global stream_instances
.proc stream_instances
    lda cam_kind
    bne :+
    rts
:   ; Check a quarter of the slots each frame.
    lda frame_count
    and #3
    tax
slot:
    ldy i_type,x
    beq next_slot
    cpy follow_type
    beq next_slot
    lda obj_sprite,y
    beq next_slot
    ; Keep it if (position - camera + 128) is under 512 on both axes.
    sec
    lda i_x_lo,x
    sbc cam_x
    tay
    lda i_x_hi,x
    sbc cam_x+1
    cpy #128
    adc #0
    cmp #2
    bcs far
    lda i_y_lo,x
    sbc cam_y                   ; carry is clear; one pixel does not matter
    tay
    lda i_y_hi,x
    sbc cam_y+1
    cpy #128
    adc #0
    cmp #2
    bcc next_slot
far:
    jsr free_slot
    ldy i_source,x
    beq next_slot
    lda #UNLOADED
    sta src_state-1,y
next_slot:
    inx
    inx
    inx
    inx
    cpx #MAX_INSTANCES
    bcc slot

    lda src_count
    beq done
    cmp #SCAN_COUNT
    bcc :+
    lda #SCAN_COUNT
:   pha
    jsr find_near
    pla
    sta src_left
    ldy src_next
place:
    lda src_state,y
    cmp #ACTIVE
    bcs next_place
    jsr is_near
    bcs near
    lda #WAITING
    sta src_state,y
    beq next_place
near:
    lda src_state,y
    bne next_place              ; UNLOADED
    jsr spawn
    ldy src_index
next_place:
    iny
    cpy src_count
    bcc :+
    ldy #0
:   dec src_left
    bne place
    sty src_next
done:
    rts
.endproc

; Empties slot X, which is in use. Keeps X.
.proc free_slot
    ldy i_type,x
    lda type_count,y
    sec
    sbc #1
    sta type_count,y
    lda #0
    sta i_type,x
    rts
.endproc

; Frees instance X, for good if it was placed in the room. Keeps X.
.proc instance_destroy
    lda i_type,x
    beq :+                      ; the event has destroyed it already
    jsr free_slot
    ldy i_source,x
    beq :+
    lda #DESTROYED
    sta src_state-1,y
:   rts
.endproc

.proc instance_destroy_other
    ldx other
    jsr instance_destroy
    ldx self
    rts
.endproc
