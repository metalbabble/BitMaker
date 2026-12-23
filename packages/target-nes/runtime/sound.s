; Music and sound effects. Everything here runs inside NMI, in the sound bank, next to the songs.
; Game code never calls it: it leaves requests in zero page, which play on the next frame.
; Only assembled into games that have songs or sound effects. See docs/specs/audio.md.
.include "bitmaker.inc"

FAMISTUDIO_CFG_EXTERNAL     = 1
FAMISTUDIO_CFG_NTSC_SUPPORT = 1
FAMISTUDIO_CFG_SFX_SUPPORT  = 1
FAMISTUDIO_CFG_SFX_STREAMS  = SOUND_CHANNELS
.define FAMISTUDIO_CA65_ZP_SEGMENT   ZEROPAGE
.define FAMISTUDIO_CA65_RAM_SEGMENT  WRAM
.define FAMISTUDIO_CA65_CODE_SEGMENT SOUND

.include "sound_features.inc"   ; written by the build: what the project's songs need
.include "famistudio/famistudio_ca65.s"

.global song_lo, song_hi, sound_list
.global sound_init, sound_frame

.segment "SOUND"

; A header with no songs, so the engine has something to start with.
no_song:
    .byte 0
    .word no_song, no_song

.proc sound_init
    lda #1                      ; NTSC
    ldx #<no_song
    ldy #>no_song
    jsr famistudio_init
    ldx #<sound_list
    ldy #>sound_list
    jmp famistudio_sfx_init
.endproc

; Starts the effect asked for on a channel, if any.
.macro START_SOUND channel
    .local skip
    ldy sound_request+channel
    beq skip
    lda #0
    sta sound_request+channel
    dey
    tya
    ldx #FAMISTUDIO_SFX_STRUCT_SIZE*channel
    jsr famistudio_sfx_play
skip:
.endmacro

.proc sound_frame
    ldx song_request
    beq sounds
    lda #0
    sta song_request
    cpx #SONG_STOP
    bne play
    jsr famistudio_music_stop
    jmp sounds
play:
    ldy song_hi-1,x
    lda song_lo-1,x
    tax
    lda #1
    jsr famistudio_init         ; each song is its own export, with its own instruments
    lda #0
    jsr famistudio_music_play
sounds:
    START_SOUND 0
    START_SOUND 1
    jmp famistudio_update
.endproc
