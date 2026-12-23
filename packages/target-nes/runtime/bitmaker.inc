; Shared declarations for the runtime and for generated code.
; See docs/specs/nes-runtime.md. MAX_INSTANCES, USER_BYTES and MAX_PLACED must match src/limits.ts.

.macpack longbranch

MAX_INSTANCES = 24
USER_BYTES    = 16              ; user variable bytes per instance
MAX_PLACED    = 200             ; instances placed in one room
NO_ROOM       = $ff
SOUND_BANK    = 6               ; must match soundBank in src/limits.ts
SOUND_CHANNELS = 2              ; effects at once: one pulse, one noise. Must match SOUND_CHANNELS in src/sound.ts
MAX_STATUS    = 32              ; hardware sprites in the status display
SONG_STOP     = $ff             ; song_request value that stops the music

CAMERA_FIXED      = 0           ; must match CAMERA_KINDS in src/codegen.ts
CAMERA_HORIZONTAL = 1
CAMERA_VERTICAL   = 2
CAMERA_GRID       = 3

PPU_CTRL   = $2000
PPU_MASK   = $2001
PPU_STATUS = $2002
OAM_ADDR   = $2003
PPU_SCROLL = $2005
PPU_ADDR   = $2006
PPU_DATA   = $2007
OAM_DMA    = $4014
JOY1       = $4016

; Writes A to an MMC1 register, one bit at a time. NMI also switches banks, to play sound, so the main
; loop must use MAIN_MMC1_WRITE, which stops NMI from cutting in halfway.
.macro MMC1_WRITE register
    .repeat 4
    sta register
    lsr a
    .endrepeat
    sta register
.endmacro

.macro MAIN_MMC1_WRITE register
    inc mapper_busy
    MMC1_WRITE register
    dec mapper_busy
.endmacro

; --- zero page ---
.globalzp acc, tmp              ; 16-bit expression registers
.globalzp self, other           ; current instance slots; X always holds self in event code
.globalzp pad, pad_pressed, pad_released
.globalzp px, py, arg_type      ; arguments of solid_at and instance_create
.globalzp room_now, room_next, frame_count, jptr
.globalzp ppu_mask, ppu_ctrl, scroll_x, scroll_y, vram_end
.globalzp cam_x, cam_y, cam_max_x, cam_max_y, cam_to_x, cam_to_y
.globalzp cam_kind, cam_offset_x, cam_slot, follow_type
.globalzp prg_bank, mapper_busy  ; bank at $8000; set prg_bank before switching
.globalzp song_current, song_request, sound_request
.globalzp room_w_last, room_h_last, arg_source
.globalzp text_ptr, text_bank   ; text for message_show and message_ask; text_ptr also for draw_text
.globalzp box_open, box_clip

; --- instance slots, indexed by X (self) or Y (other) ---
.global i_type
.global i_x_sub, i_x_lo, i_x_hi, i_y_sub, i_y_lo, i_y_hi
.global i_hspeed_lo, i_hspeed_hi, i_vspeed_lo, i_vspeed_hi
.global i_image, i_image_timer, i_alarm0, i_alarm1
; i_facing: direction of the last grid_move, as in grid_move's table rows (0-3).
; i_grid: frames left of a grid step. i_source: placed instance number + 1, or 0.
.global i_grid, i_source, i_facing
.global i_user                  ; USER_BYTES arrays of MAX_INSTANCES bytes

; --- cartridge RAM ---
.global vram_buf
.global row_lo, row_hi          ; address of each row of the room map

; --- runtime routines callable from generated code ---
.global mul16                   ; acc = acc * tmp (low 16 bits)
.global solid_at                ; carry set if the block at px,py is solid
.global instance_create         ; arg_type at px,py; runs its create event
.global instance_destroy        ; frees instance X
.global instance_destroy_other
.global grid_move               ; Y = direction (left, right, up, down) * 3 + speed (1, 2, 4)
.global music_play              ; A = song number, from 1. Does nothing if it is already playing
.global music_stop
.global nothing                 ; an empty event

.global interact                ; runs the interact event of the instance ahead of X

; --- parts that only some games contain ---
.global to_digits, digits       ; digits.s
.global message_show, message_ask ; message.s
.global draw_text, draw_number, draw_sprite, status ; status.s
.globalzp status_end, status_shown
.global game_save, game_load, save_exists ; save.s; save_exists sets carry

; --- supplied by generated code ---
.global game_init
.global chr_data
.global palette_data
.global start_room
.global room_lo, room_hi, room_bank
.global block_tl, block_tr, block_bl, block_br, block_solid, block_palette
.global obj_sprite, obj_flags, obj_w, obj_h
.global obj_right, obj_bottom   ; width and height less one
.global spr_base, spr_frames, spr_frame_tiles, spr_duration, spr_cols, spr_rows, spr_palette
.global evt_create_lo, evt_create_hi, evt_step_lo, evt_step_hi
.global evt_interact_lo, evt_interact_hi
.global evt_alarm0_lo, evt_alarm0_hi, evt_alarm1_lo, evt_alarm1_hi
.global col_a, col_b, col_lo, col_hi

; Bits of obj_flags; must match src/codegen.ts.
OBJ_TILE_COLLISION = %00000001
OBJ_BLOCKS_STEPS   = %00000010
OBJ_INTERACT       = %00000100
