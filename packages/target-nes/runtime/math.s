; Division, remainders, fixed-point products and random numbers. Everything here keeps X.
.include "bitmaker.inc"

.segment "ZEROPAGE"
remainder:      .res 2          ; also the high half of a product
sign:           .res 1          ; bit 7 set when the result is negative
extra:          .res 1          ; low byte of a 24-bit dividend or a product
spare:          .res 1
seed:           .res 2          ; never 0 once random_step has run

.segment "CODE"

; acc = acc / tmp, rounded toward zero, or 0 when tmp is 0.
.proc divide
    jsr magnitudes
    bcs zero
    jsr divide_unsigned
    jmp apply_sign
zero:
    rts
.endproc

; acc = acc % tmp, with the sign of acc, or 0 when tmp is 0.
.proc modulo
    lda acc+1
    pha
    jsr magnitudes
    pla
    bcs zero
    sta sign
    jsr divide_unsigned
    lda remainder
    sta acc
    lda remainder+1
    sta acc+1
    jmp apply_sign
zero:
    rts
.endproc

; acc = acc / tmp for two fixed values: 256 * acc / tmp.
.proc divide_fixed
    jsr magnitudes
    bcs zero
    lda #0
    sta extra
    sta remainder
    sta remainder+1
    ldy #24
loop:
    asl extra
    rol acc
    rol acc+1
    jsr subtract_once
    bcc :+
    inc extra
:   dey
    bne loop
    lda acc
    sta acc+1
    lda extra
    sta acc
    jmp apply_sign
zero:
    rts
.endproc

; acc = acc * tmp for two fixed values, rounded toward zero.
.proc mul_fixed
    jsr magnitudes
    bcs zero
    lda #0
    sta remainder
    sta remainder+1
    ldy #16
loop:
    lsr tmp+1
    ror tmp
    bcc :+
    clc
    lda remainder
    adc acc
    sta remainder
    lda remainder+1
    adc acc+1
    sta remainder+1
:   ror remainder+1
    ror remainder
    ror spare
    ror extra
    dey
    bne loop
    lda spare                   ; bits 8-23 of the product
    sta acc
    lda remainder
    sta acc+1
    jmp apply_sign
zero:
    rts
.endproc

; Makes acc and tmp positive and sets `sign` for a product or quotient. When tmp is 0, sets acc to 0
; and returns with carry set.
.proc magnitudes
    lda tmp
    ora tmp+1
    beq zero
    lda acc+1
    eor tmp+1
    sta sign
    lda acc+1
    bpl :+
    jsr negate
:   lda tmp+1
    bpl :+
    sec
    lda #0
    sbc tmp
    sta tmp
    lda #0
    sbc tmp+1
    sta tmp+1
:   clc
    rts
zero:
    sta acc
    sta acc+1
    sec
    rts
.endproc

.proc apply_sign
    lda sign
    bmi negate
    rts
.endproc

.proc negate
    sec
    lda #0
    sbc acc
    sta acc
    lda #0
    sbc acc+1
    sta acc+1
    rts
.endproc

; acc = acc / tmp and remainder, unsigned. tmp must be from 1 to $8000.
.proc divide_unsigned
    lda #0
    sta remainder
    sta remainder+1
    ldy #16
loop:
    asl acc
    rol acc+1
    jsr subtract_once
    bcc :+
    inc acc
:   dey
    bne loop
    rts
.endproc

; Shifts carry into the remainder, then takes tmp off if it fits, which sets carry.
.proc subtract_once
    rol remainder
    rol remainder+1
    sec
    lda remainder
    sbc tmp
    sta spare
    lda remainder+1
    sbc tmp+1
    bcc :+
    sta remainder+1
    lda spare
    sta remainder
:   rts
.endproc

; acc = a random number from 0 to acc - 1, or 0 when acc is not positive.
.proc random
    lda acc+1
    bmi nothing_to_choose
    ora acc
    beq nothing_to_choose
    lda acc
    sta tmp
    lda acc+1
    sta tmp+1
    jsr random_step
    lda seed
    sta acc
    lda seed+1
    sta acc+1
    jsr divide_unsigned
    lda remainder
    sta acc
    lda remainder+1
    sta acc+1
    rts
nothing_to_choose:
    lda #0
    sta acc
    sta acc+1
    rts
.endproc

; Moves on once a frame, and by more when a button is pressed, so no two games go the same way.
.proc random_stir
    lda pad_pressed
    beq random_step
    eor frame_count
    eor seed
    sta seed
.endproc                        ; falls through

; The next of 65535 numbers, by shifting and combining: 7 left, 9 right, 8 left.
.proc random_step
    lda seed
    ora seed+1
    bne :+
    lda #$a5                    ; 0 would stay 0
    sta seed
:   lda seed+1
    lsr a
    lda seed
    ror a
    eor seed+1
    sta seed+1
    ror a
    eor seed
    sta seed
    eor seed+1
    sta seed+1
    rts
.endproc
