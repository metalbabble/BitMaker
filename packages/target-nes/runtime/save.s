; Saves in battery-backed RAM. See docs/specs/text-and-saves.md.
;
; Two copies are written one after the other, so one is always whole. Each takes two pages: a header, then
; the globals.
.include "bitmaker.inc"
.global globals, global_bytes, save_signature
.globalzp ptr_a, ptr_b

COPY_1    = $7c00               ; must match saveAddress in src/limits.ts
COPY_2    = $7e00
SIGNATURE = 4                   ; bytes at the start of the header
SUM       = 4                   ; the rest of the header
ROOM      = 6

.segment "ZEROPAGE"
sum_1:          .res 1
sum_2:          .res 1

.segment "CODE"

; Points ptr_a at the header of the copy in page A, and ptr_b at its globals.
.proc use_copy
    sta ptr_a+1
    clc
    adc #1
    sta ptr_b+1
    lda #0
    sta ptr_a
    sta ptr_b
    rts
.endproc

.proc add_byte
    clc
    adc sum_1
    sta sum_1
    clc
    adc sum_2
    sta sum_2
    rts
.endproc

; Works out the checksum of the copy in use.
.proc add_up
    lda #1
    sta sum_1
    lsr a
    sta sum_2
    ldy #ROOM
    lda (ptr_a),y
    jsr add_byte
    lda #<global_bytes
    ora #>global_bytes
    beq done
    ldy #0
:   lda (ptr_b),y
    jsr add_byte
    iny
    cpy #<global_bytes          ; 0 means 256
    bne :-
done:
    rts
.endproc

.proc write_copy
    jsr use_copy
    ldy #0
    lda save_signature          ; not a save until it is finished
    eor #$ff
    sta (ptr_a),y
    ldy #ROOM
    lda room_now
    sta (ptr_a),y
    lda #<global_bytes
    ora #>global_bytes
    beq :++
    ldy #0
:   lda globals,y
    sta (ptr_b),y
    iny
    cpy #<global_bytes
    bne :-
:   jsr add_up
    ldy #SUM
    lda sum_1
    sta (ptr_a),y
    iny
    lda sum_2
    sta (ptr_a),y
    ldy #SIGNATURE-1
:   lda save_signature,y
    sta (ptr_a),y
    dey
    bpl :-
    rts
.endproc

; Carry set if the copy in page A is whole and belongs to this game. Leaves it in use.
.proc check_copy
    jsr use_copy
    ldy #SIGNATURE-1
:   lda save_signature,y
    cmp (ptr_a),y
    bne bad
    dey
    bpl :-
    jsr add_up
    ldy #SUM
    lda sum_1
    cmp (ptr_a),y
    bne bad
    iny
    lda sum_2
    cmp (ptr_a),y
    bne bad
    sec
    rts
bad:
    clc
    rts
.endproc

; Carry set if there is a save, which is then in use. Keeps X.
.proc save_exists
    lda #>COPY_1
    jsr check_copy
    bcs :+
    lda #>COPY_2
    jsr check_copy
:   rts
.endproc

; Keeps X.
.proc game_save
    lda #>COPY_1
    jsr write_copy
    lda #>COPY_2
    jmp write_copy
.endproc

; Brings back the globals and asks for the saved room. Does nothing without a save. Keeps X.
.proc game_load
    jsr save_exists
    bcc none
    ldy #ROOM
    lda (ptr_a),y
    sta room_next
    lda #<global_bytes
    ora #>global_bytes
    beq none
    ldy #0
:   lda (ptr_b),y
    sta globals,y
    iny
    cpy #<global_bytes
    bne :-
none:
    rts
.endproc
