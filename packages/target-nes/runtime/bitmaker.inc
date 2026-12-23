; Shared declarations for the runtime and for generated code.
; See docs/specs/nes-runtime.md. MAX_INSTANCES and USER_BYTES must match src/limits.ts.

.macpack longbranch

MAX_INSTANCES = 24
USER_BYTES    = 16              ; user variable bytes per instance
NO_ROOM       = $ff

PPU_CTRL   = $2000
PPU_MASK   = $2001
PPU_STATUS = $2002
OAM_ADDR   = $2003
PPU_SCROLL = $2005
PPU_ADDR   = $2006
PPU_DATA   = $2007
OAM_DMA    = $4014
JOY1       = $4016

; --- zero page ---
.globalzp acc, tmp              ; 16-bit expression registers
.globalzp self, other           ; current instance slots; X always holds self in event code
.globalzp pad, pad_pressed, pad_released
.globalzp px, py, arg_type      ; arguments of solid_at and instance_create
.globalzp room_next, frame_count, jptr

; --- instance slots, indexed by X (self) or Y (other) ---
.global i_type
.global i_x_sub, i_x_lo, i_x_hi, i_y_sub, i_y_lo, i_y_hi
.global i_hspeed_lo, i_hspeed_hi, i_vspeed_lo, i_vspeed_hi
.global i_image, i_image_timer, i_alarm0, i_alarm1
.global i_user                  ; USER_BYTES arrays of MAX_INSTANCES bytes

; --- runtime routines callable from generated code ---
.global mul16                   ; acc = acc * tmp (low 16 bits)
.global solid_at                ; carry set if the block at px,py is solid
.global instance_create         ; arg_type at px,py; runs its create event
.global nothing                 ; an empty event

; --- supplied by generated code ---
.global game_init
.global chr_data
.global palette_data
.global start_room
.global room_lo, room_hi
.global block_tl, block_tr, block_bl, block_br, block_solid
.global obj_sprite, obj_flags, obj_w, obj_h
.global spr_base, spr_frames, spr_frame_tiles, spr_duration, spr_cols, spr_rows, spr_palette
.global evt_create_lo, evt_create_hi, evt_step_lo, evt_step_hi
.global evt_alarm0_lo, evt_alarm0_hi, evt_alarm1_lo, evt_alarm1_hi
.global col_a, col_b, col_lo, col_hi

OBJ_TILE_COLLISION = %00000001
