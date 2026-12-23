; Camera movement, streaming the background, and the queue of video memory writes.
; See docs/specs/scrolling.md.
;
; Background memory is a ring of 32 columns or 30 rows of blocks. Whenever a new column or row of
; blocks comes into view, it is read from the room map and queued; NMI writes it in the same
; vertical blank that moves the picture.
.include "bitmaker.inc"
.globalzp ptr_a, ptr_b

MAX_SPEED      = 8              ; pixels per frame; at most one block edge may be crossed
MAX_GRID_SPEED = 4              ; at most one part of a row may be due (see step_grid_y)

ACROSS = %10001000              ; PPU_CTRL: NMI on, sprites at $1000, step 1
DOWN   = %10001100              ; the same, step 32

.segment "WRAM"
; Entries: PPU_CTRL value, address high, address low, count, data. A zero ends the queue.
vram_buf:       .res 128

.segment "ZEROPAGE"
cam_x:          .res 2          ; top-left of the screen, in room pixels
cam_y:          .res 2
cam_max_x:      .res 2
cam_max_y:      .res 2
cam_to_x:       .res 2          ; where the camera wants to be
cam_to_y:       .res 2
cam_kind:       .res 1
cam_offset_x:   .res 1          ; the followed object's distance from the left of the screen
cam_slot:       .res 1
follow_type:    .res 1          ; 0 = none
scroll_x:       .res 1
scroll_y:       .res 1
ppu_ctrl:       .res 1
vram_end:       .res 1
old_a:          .res 1
old_b:          .res 1
old_c:          .res 1
q_row:          .res 1          ; map row being read
q_col:          .res 1          ; map column being read
q_left:         .res 1          ; block numbers; q_right must follow q_left
q_right:        .res 1
q_side:         .res 1
q_count:        .res 1
q_total:        .res 1
q_hi:           .res 1
q_lo:           .res 1
q_slot:         .res 1          ; row within a 15-row screen of background memory
q_tmp:          .res 1
q_attr:         .res 8

.globalzp q_row, q_col, q_hi, q_tmp, q_slot
.global locate_row, first_column

.segment "CODE"

; A = (address + offset) / 16
.macro BLOCK_AT address, offset
    lda address
    clc
    adc #offset
    sta q_tmp
    lda address+1
    adc #0
    asl a
    asl a
    asl a
    asl a
    sta q_lo
    lda q_tmp
    lsr a
    lsr a
    lsr a
    lsr a
    ora q_lo
.endmacro

; Moves `cam` toward `target` by at most `limit` pixels.
.macro APPROACH cam, target, limit
    .local negative, clamp, clamp_negative, add, subtract, done
    sec
    lda target
    sbc cam
    tay
    lda target+1
    sbc cam+1
    bmi negative
    bne clamp
    cpy #limit+1
    bcc add
clamp:
    ldy #limit
add:
    tya
    clc
    adc cam
    sta cam
    bcc done
    inc cam+1
    bcs done
negative:
    cmp #$ff
    bne clamp_negative
    cpy #256-limit
    bcs subtract
clamp_negative:
    ldy #256-limit
subtract:
    tya
    clc
    adc cam
    sta cam
    lda cam+1
    adc #$ff
    sta cam+1
done:
.endmacro

; Where one axis of the camera should be to centre instance X, kept inside the room.
.macro TARGET_AXIS lo, hi, speed_lo, speed_hi, offset, max, target
    .local exact, zero, limit, done
    sec
    lda lo,x
    sbc offset
    sta target
    lda hi,x
    sbc #0
    sta target+1
    bmi zero
    lda cam_kind
    cmp #CAMERA_GRID
    bne exact
    ; A grid camera rests on whole blocks and only leaves them along with a grid step.
    lda i_grid,x
    beq :+
    lda speed_lo,x
    ora speed_hi,x
    bne exact
:   lda target
    clc
    adc #8
    and #$f0
    sta target
    bcc exact
    inc target+1
exact:
    lda max
    cmp target
    lda max+1
    sbc target+1
    bcs done
    lda max
    sta target
    lda max+1
    sta target+1
    bcc done
zero:
    lda #0
    sta target
    sta target+1
done:
.endmacro

; Sets cam_to_x and cam_to_y. The camera stays put while there is nothing to follow.
.global camera_target
.proc camera_target
    lda follow_type
    beq stay
    ldx cam_slot
    cmp i_type,x
    beq found
    ldx #MAX_INSTANCES-1
:   cmp i_type,x
    beq found
    dex
    bpl :-
stay:
    lda cam_x
    sta cam_to_x
    lda cam_x+1
    sta cam_to_x+1
    lda cam_y
    sta cam_to_y
    lda cam_y+1
    sta cam_to_y+1
    rts
found:
    stx cam_slot
    TARGET_AXIS i_x_lo, i_x_hi, i_hspeed_lo, i_hspeed_hi, cam_offset_x, cam_max_x, cam_to_x
    TARGET_AXIS i_y_lo, i_y_hi, i_vspeed_lo, i_vspeed_hi, #112, cam_max_y, cam_to_y
    rts
.endproc

; Moves the camera one frame and queues whatever comes into view.
.global run_camera
.proc run_camera
    lda #0
    sta vram_end
    sta vram_buf
    lda cam_kind
    beq done                    ; CAMERA_FIXED
    jsr camera_target
    lda cam_kind
    cmp #CAMERA_GRID
    beq grid
    cmp #CAMERA_VERTICAL
    beq vertical
    jsr step_x
    jmp finish
vertical:
    jsr step_y
    jmp finish
grid:
    ; One axis at a time: finish the block that is under way before starting another.
    lda cam_y
    and #$0f
    bne grid_y
    lda cam_x
    and #$0f
    bne grid_x
    lda cam_x
    cmp cam_to_x
    bne grid_x
    lda cam_x+1
    cmp cam_to_x+1
    beq grid_y
grid_x:
    jsr step_grid_x
    jmp finish
grid_y:
    jsr step_grid_y
finish:
    ldx vram_end
    lda #0
    sta vram_buf,x
    jmp set_scroll
done:
    rts
.endproc

.macro STEP_X limit
    .local not_right, not_left
    BLOCK_AT cam_x, 15
    sta old_a
    BLOCK_AT cam_x, 0
    sta old_b
    APPROACH cam_x, cam_to_x, limit
    BLOCK_AT cam_x, 15
    cmp old_a
    beq not_right
    bcc not_right
    clc
    adc #15
    jmp queue_column
not_right:
    BLOCK_AT cam_x, 0
    cmp old_b
    bcs not_left
    jmp queue_column
not_left:
    rts
.endmacro

.proc step_x
    STEP_X MAX_SPEED
.endproc

.proc step_grid_x
    STEP_X MAX_GRID_SPEED
.endproc

.proc step_y
    BLOCK_AT cam_y, 15
    sta old_a
    BLOCK_AT cam_y, 0
    sta old_b
    APPROACH cam_y, cam_to_y, MAX_SPEED
    BLOCK_AT cam_y, 15
    cmp old_a
    beq not_down
    bcc not_down
    clc
    adc #14
    jmp queue_row
not_down:
    BLOCK_AT cam_y, 0
    cmp old_b
    bcs not_up
    jmp queue_row
not_up:
    rts
.endproc

; With side-by-side screens, the row coming in uses the same memory as the row going out. Each part
; is swapped when it causes the least harm, so what is wrong stays within 8 pixels of the top and
; bottom edges, which TVs hide: upper tiles 4 pixels into a block, colours at 8, lower tiles at 12.
; Which rows are loaded depends only on cam_y, so the camera may turn back at any time.
.macro GRID_PART offset, old, load
    .local next, up
    BLOCK_AT cam_y, offset
    cmp old
    beq next
    bcc up
    clc
    adc #14
up:
    sta q_row
    load
    rts
next:
.endmacro

.proc step_grid_y
    BLOCK_AT cam_y, 12
    sta old_a
    BLOCK_AT cam_y, 8
    sta old_b
    BLOCK_AT cam_y, 4
    sta old_c
    APPROACH cam_y, cam_to_y, MAX_GRID_SPEED
    GRID_PART 12, old_a, jsr queue_upper_tiles
    GRID_PART 8, old_b, jsr queue_colors
    GRID_PART 4, old_c, jsr queue_lower_tiles
    rts
.endproc

; Queues map row A in one go. For cameras with a spare row of background memory.
.global queue_row
.proc queue_row
    sta q_row
    jsr queue_upper_tiles
    jsr queue_lower_tiles
    jmp queue_colors
.endproc

; Queues map column A: two strips of 30 tiles and 8 bytes of colours. Always starts the queue.
STRIP_1 = vram_buf
STRIP_2 = vram_buf + 34
COLORS  = vram_buf + 68
.global queue_column
.proc queue_column
    sta q_col
    and #1
    sta q_side
    lda q_col
    and #$10
    lsr a
    lsr a
    ora #$20
    sta STRIP_1+1
    sta STRIP_2+1
    ora #$03
    sta q_hi
    lda q_col
    and #$0f
    asl a
    sta STRIP_1+2
    ora #1
    sta STRIP_2+2
    lsr a
    lsr a
    ora #$c0
    sta q_slot                  ; borrowed: low address of the first colour byte
    lda #DOWN
    sta STRIP_1
    sta STRIP_2
    lda #30
    sta STRIP_1+3
    sta STRIP_2+3
    lda q_col
    and #$fe
    sta q_col                   ; colours cover pairs of columns

    lda #0
    ldx #7
:   sta q_attr,x
    dex
    bpl :-
    sta q_row
    ldx cam_kind
    cpx #CAMERA_GRID
    bne :+
    BLOCK_AT cam_y, 0
    sta q_row
:   cmp #15                     ; position of the first row in background memory
    bcc :+
    sbc #15
    bcs :-
:   asl a
    tax
    lda #15
    sta q_count
row:
    ldy q_row
    lda row_lo,y
    sta ptr_a
    lda row_hi,y
    sta ptr_a+1
    ldy q_col
    lda (ptr_a),y
    sta q_left
    iny
    lda (ptr_a),y
    sta q_right
    ldy q_side
    lda q_left,y
    tay
    lda block_tl,y
    sta STRIP_1+4,x
    lda block_bl,y
    sta STRIP_1+5,x
    lda block_tr,y
    sta STRIP_2+4,x
    lda block_br,y
    sta STRIP_2+5,x
    ldy q_right
    lda block_palette,y
    asl a
    asl a
    ldy q_left
    ora block_palette,y
    sta q_tmp
    txa
    lsr a
    lsr a                       ; carry: the lower half of a colour byte
    tay
    lda q_tmp
    bcc :+
    asl a
    asl a
    asl a
    asl a
:   ora q_attr,y
    sta q_attr,y
    inx
    inx
    cpx #30
    bne :+
    ldx #0
:   inc q_row
    dec q_count
    bne row

    ; Stepping by 32 reaches every fourth colour byte, so write them in pairs.
    ldy #0
    ldx #0
colors:
    lda #DOWN
    sta COLORS,x
    lda q_hi
    sta COLORS+1,x
    lda q_slot
    sta COLORS+2,x
    clc
    adc #8
    sta q_slot
    lda #2
    sta COLORS+3,x
    lda q_attr,y
    sta COLORS+4,x
    lda q_attr+4,y
    sta COLORS+5,x
    txa
    clc
    adc #6
    tax
    iny
    cpy #4
    bne colors
    lda #68+24
    sta vram_end
    rts
.endproc

; Finds where map row q_row lives: q_slot is the row in its screen, q_hi the screen's address.
.proc locate_row
    lda q_row
:   cmp #30
    bcc :+
    sbc #30
    bcs :-
:   ldy #$20
    cmp #15
    bcc :+
    sbc #15
    ldy #$28
:   sta q_slot
    sty q_hi
    rts
.endproc

; Queues 16 blocks' worth of one line of tiles from map row q_row.
.macro QUEUE_TILES left, right, line
    .local segment, fits, block, done
    jsr first_column
    jsr locate_row
    lda q_slot
    lsr a
    lsr a
    ora q_hi
    sta q_hi
    lda q_slot
    and #3
    lsr a
    ror a
    ror a                       ; times 64
    ora #line * 32
    sta q_lo
    ldy q_row
    lda row_lo,y
    sta ptr_a
    lda row_hi,y
    sta ptr_a+1
    lda #16
    sta q_total
    ldx vram_end
segment:                        ; at most two: up to the edge of a screen, then the next screen
    lda q_col
    and #$0f
    eor #$0f
    clc
    adc #1                      ; blocks left in this screen
    cmp q_total
    bcc fits
    lda q_total
fits:
    sta q_count
    lda #ACROSS
    sta vram_buf,x
    lda q_col
    and #$10
    lsr a
    lsr a
    ora q_hi
    sta vram_buf+1,x
    lda q_col
    and #$0f
    asl a
    ora q_lo
    sta vram_buf+2,x
    lda q_count
    asl a
    sta vram_buf+3,x
    lda q_total
    sec
    sbc q_count
    sta q_total
    inx
    inx
    inx
    inx
block:
    ldy q_col
    lda (ptr_a),y
    tay
    lda left,y
    sta vram_buf,x
    lda right,y
    sta vram_buf+1,x
    inx
    inx
    inc q_col
    dec q_count
    bne block
    lda q_total
    beq done
    jmp segment
done:
    stx vram_end
    rts
.endmacro

.proc queue_upper_tiles
    QUEUE_TILES block_tl, block_tr, 0
.endproc

.proc queue_lower_tiles
    QUEUE_TILES block_bl, block_br, 1
.endproc

.proc first_column
    BLOCK_AT cam_x, 0
    sta q_col
    rts
.endproc

; Queues the colours of map row q_row. A colour byte also covers the row above or below, so that
; row's colours are read again.
.proc queue_colors
    jsr locate_row
    lda q_row
    sta old_a                   ; the upper of the two rows
    sta old_b                   ; the lower
    lda q_slot
    cmp #14
    beq rows_known              ; the last row of a screen has a colour byte to itself
    lsr a
    bcs odd
    inc old_b
    lda cam_kind
    cmp #CAMERA_GRID
    bne rows_known
    BLOCK_AT cam_y, 8
    clc
    adc #14
    cmp old_b
    bcs rows_known
    lda old_b
    sbc #14                     ; carry is clear, so this subtracts 15
    sta old_b
    jmp rows_known
odd:
    dec old_a
    lda cam_kind
    cmp #CAMERA_GRID
    bne rows_known
    BLOCK_AT cam_y, 8
    cmp old_a
    beq rows_known
    bcc rows_known
    lda old_a
    clc
    adc #15
    sta old_a
rows_known:
    ldy old_a
    lda row_lo,y
    sta ptr_a
    lda row_hi,y
    sta ptr_a+1
    ldy old_b
    lda row_lo,y
    sta ptr_b
    lda row_hi,y
    sta ptr_b+1

    jsr first_column
    lsr a
    lda #8
    adc #0                      ; an odd first column needs a ninth byte
    sta q_total
    lda q_col
    and #$fe
    sta q_col
    lda q_slot
    and #$0e
    asl a
    asl a
    ora #$c0
    sta q_slot                  ; low address of the row of colour bytes
    ldx vram_end
segment:
    lda q_col
    lsr a
    and #7
    sta q_tmp
    lda #8
    sec
    sbc q_tmp
    cmp q_total
    bcc :+
    lda q_total
:   sta q_count
    sta vram_buf+3,x
    lda #ACROSS
    sta vram_buf,x
    lda q_col
    and #$10
    lsr a
    lsr a
    ora q_hi
    ora #$03
    sta vram_buf+1,x
    lda q_slot
    ora q_tmp
    sta vram_buf+2,x
    lda q_total
    sec
    sbc q_count
    sta q_total
    inx
    inx
    inx
    inx
byte:
    ldy q_col
    iny
    lda (ptr_b),y
    tay
    lda block_palette,y
    asl a
    asl a
    sta q_tmp
    ldy q_col
    lda (ptr_b),y
    tay
    lda q_tmp
    ora block_palette,y
    asl a
    asl a
    sta q_tmp
    ldy q_col
    iny
    lda (ptr_a),y
    tay
    lda q_tmp
    ora block_palette,y
    asl a
    asl a
    sta q_tmp
    ldy q_col
    lda (ptr_a),y
    tay
    lda q_tmp
    ora block_palette,y
    sta vram_buf,x
    inx
    inc q_col
    inc q_col
    dec q_count
    bne byte
    lda q_total
    beq done
    jmp segment
done:
    stx vram_end
    rts
.endproc

; Writes the queue to video memory. Only during vertical blank or with the display off.
; The longest queue, a column, takes about 1,300 cycles.
.global flush_vram
.proc flush_vram
    ldx #0
entry:
    lda vram_buf,x
    beq done
    sta PPU_CTRL
    lda vram_buf+1,x
    sta PPU_ADDR
    lda vram_buf+2,x
    sta PPU_ADDR
    ldy vram_buf+3,x
    inx
    inx
    inx
    inx
:   lda vram_buf,x
    sta PPU_DATA
    inx
    dey
    bne :-
    beq entry
done:
    rts
.endproc

; Works out the scroll registers for NMI from the camera position.
.global set_scroll
.proc set_scroll
    lda cam_x
    sta scroll_x
    lda cam_x+1
    and #1
    ora #ACROSS
    sta ppu_ctrl
    lda cam_y
    ldy cam_y+1
screen:                         ; background memory is 240 lines per screen, not 256
    cpy #0
    bne :+
    cmp #240
    bcc done
:   sec
    sbc #240
    bcs :+
    dey
:   sta scroll_y
    lda ppu_ctrl
    eor #2
    sta ppu_ctrl
    lda scroll_y
    jmp screen
done:
    sta scroll_y
    rts
.endproc
