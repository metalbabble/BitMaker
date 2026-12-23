; What messages and the status display share: turning numbers into digits, and a pointer to text.
.include "bitmaker.inc"

.segment "ZEROPAGE"
text_ptr:       .res 2

.segment "WRAM"
digits:         .res 6          ; character numbers

.segment "RODATA"
tens_lo:        .byte <10000, <1000, <100, <10
tens_hi:        .byte >10000, >1000, >100, >10

.segment "CODE"

; Writes the signed number in acc to `digits`. Returns how many characters in X. Uses acc, tmp, A and Y.
.proc to_digits
    ldx #0
    lda acc+1
    bpl positive
    lda #10                     ; the minus sign follows the digits in the font
    sta digits
    inx
    lda #0
    sec
    sbc acc
    sta acc
    lda #0
    sbc acc+1
    sta acc+1
positive:
    ldy #0
place:
    lda #0
    sta tmp
subtract:
    lda acc
    sec
    sbc tens_lo,y
    sta tmp+1
    lda acc+1
    sbc tens_hi,y
    bcc too_small
    sta acc+1
    lda tmp+1
    sta acc
    inc tmp
    bne subtract
too_small:
    lda tmp
    bne keep
    cpx #0
    beq skip                    ; no leading zeros
    lda digits
    cmp #10
    bne zero
    cpx #1
    beq skip
zero:
    lda #0
keep:
    sta digits,x
    inx
skip:
    iny
    cpy #4
    bne place
    lda acc
    sta digits,x
    inx
    rts
.endproc
