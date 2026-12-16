import { loadImageTexture } from './imageTexture';

export const IMAGE_ASSETS: readonly string[] = [
  'images/loading_screen.jpg',
  'images/logo_cz5.png',
  'images/home_shiba_hero_3d.png',
  'images/contact_shadow_soft.png',
  'images/bubble_iridescent_3d.png',
  // Unified 3D Title Logo & UI Kits (Route A — Blender 5.2 + Sculpted 3D Icons)
  'subpkg_assets/images/ui/logo_cz5.png',
  'subpkg_assets/images/ui/btn_green_9slice.png',
  'subpkg_assets/images/ui/btn_blue_9slice.png',
  'subpkg_assets/images/ui/btn_gold_9slice.png',
  'subpkg_assets/images/ui/btn_coral_9slice.png',
  'subpkg_assets/images/ui/panel_cream_9slice.png',
  'subpkg_assets/images/ui/ribbon_teal_9slice.png',
  'subpkg_assets/images/ui/ribbon_gold_9slice.png',
  'subpkg_assets/images/ui/hud_plaque_cream.png',
  'subpkg_assets/images/ui/prop_pedestal_round.png',
  'subpkg_assets/images/ui/prop_pedestal_square.png',
  'subpkg_assets/images/ui/btn_settings_counter.png',
  'subpkg_assets/images/ui/btn_back_counter.png',
  'subpkg_assets/images/ui/icon_milestone_chest.png',
  'subpkg_assets/images/ui/victory_hero_shiba.png',
  'subpkg_assets/images/ui/fail_hero_shiba.png',
  'subpkg_assets/images/ui/icon_revive_heart.png',
  // Modern 2026 Glossy Toy-Plastic 3D UI Kit (v1.2.0)
  'subpkg_assets/images/ui/ui_pill_row_white.png',
  'subpkg_assets/images/ui/ui_pill_row_lime.png',
  'subpkg_assets/images/ui/ui_pill_row_blue.png',
  'subpkg_assets/images/ui/ui_card_floating_clean.png',
  'subpkg_assets/images/ui/ui_modal_sky_9slice.png',
  'subpkg_assets/images/ui/btn_close_coral_3d.png',
  'subpkg_assets/images/ui/ui_btn_play_lime.png',
  'subpkg_assets/images/ui/ui_btn_play_blue.png',
  'subpkg_assets/images/ui/ui_btn_play_gold.png',
  'subpkg_assets/images/ui/ui_btn_play_cyan.png',
  'subpkg_assets/images/ui/ui_btn_play_coral.png',
  'subpkg_assets/images/ui/ribbon_violet_modern.png',
  'subpkg_assets/images/ui/ribbon_gold_modern.png',
  'subpkg_assets/images/ui/ribbon_coral_modern.png',
  'subpkg_assets/images/ui/ribbon_celebration_trumpets.png',
  'subpkg_assets/images/ui/chest_closed_3d.png',
  'subpkg_assets/images/ui/stage_pedestal_3d.png',
  'subpkg_assets/images/ui/icon_gift_box_3d.png',
  'subpkg_assets/images/ui/icon_crown_3d.png',
  'subpkg_assets/images/ui/icon_ad_ticket_3d.png',
  'subpkg_assets/images/ui/ui_medallion_dish_3d.png',
  'subpkg_assets/images/ui/trophy_coins_3d.png',
  'subpkg_assets/images/ui/shield_1_gold.png',
  'subpkg_assets/images/ui/shield_2_silver.png',
  'subpkg_assets/images/ui/shield_3_bronze.png',
  'subpkg_assets/images/ui/btn_back_white_3d.png',
  'subpkg_assets/images/ui/btn_widget_tile_3d.png',
  'subpkg_assets/images/ui/btn_settings_white_3d.png',
  'subpkg_assets/images/ui/ui_medallion_gold_3d.png',
  'subpkg_assets/images/ui/ui_medallion_cyan_3d.png',
  'subpkg_assets/images/ui/ui_medallion_violet_3d.png',
  'subpkg_assets/images/ui/ui_medallion_coral_3d.png',
  'subpkg_assets/images/vfx/vfx_match_starburst.png',
  'subpkg_assets/images/vfx/vfx_soft_glow.png',
  'subpkg_assets/images/vfx/vfx_sparkle_4pt.png',
  'subpkg_assets/images/vfx/fx_star_gold.png',
  'subpkg_assets/images/vfx/fx_ribbon_coral.png',
  'subpkg_assets/images/vfx/fx_balloon_teal.png',
  'subpkg_assets/images/vfx/fx_party_popper.png',
  'subpkg_assets/images/ui/chapter_pill_cream.png',
  'subpkg_assets/images/ui/star_3d_gold.png',
  'subpkg_assets/images/ui/star_3d_empty.png',
  'subpkg_assets/images/ui/level_node_done.png',
  'subpkg_assets/images/ui/level_node_current.png',
  'subpkg_assets/images/ui/level_node_locked.png',
  'subpkg_assets/images/ui/icons_3d_sheet.png',
  'subpkg_assets/images/ui/props_3d_sheet.png',
  // Theme 1: Toyshop (Direction 2 Default)
  'subpkg_assets/images/themes/toyshop/home_bg.jpg',
  'subpkg_assets/images/themes/toyshop/game_bg.jpg',
  'subpkg_assets/images/themes/toyshop/home_gacha_back.png',
  'subpkg_assets/images/themes/toyshop/home_gacha_glass.png',
  'subpkg_assets/images/themes/toyshop/gacha_tube_back.png',
  'subpkg_assets/images/themes/toyshop/gacha_tube_glass.png',
  'subpkg_assets/images/themes/toyshop/board_frame.png',
  'subpkg_assets/images/themes/toyshop/cell_light.png',
  'subpkg_assets/images/themes/toyshop/cell_tint.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_front.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_cheer.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_anim_sheet.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_l.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_tilt_r.png',
  'subpkg_assets/images/themes/toyshop/mascot_shiba_loading.png',
  // High-DPI 3D Piece Packs & Special Pieces
  'subpkg_assets/images/pieces/blindbox_sheet.png',
  'subpkg_assets/images/pieces/blindbox_action_sheet.png',
  'subpkg_assets/images/pieces/crystal_core_sheet.png',
  'subpkg_assets/images/pieces/contact_shadow.png',
  'subpkg_assets/images/pieces/special_wild.png',
  'subpkg_assets/images/pieces/special_wild_action.png',
  'subpkg_assets/images/pieces/special_bomb.png',
  'subpkg_assets/images/pieces/special_rocket_h.png',
  'subpkg_assets/images/pieces/special_rocket_v.png',
  'subpkg_assets/images/pieces/special_block.png',
  'subpkg_assets/images/pieces/special_block_2.png',
  'subpkg_assets/images/pieces/special_mystery_box.png',
  'subpkg_assets/images/pieces/special_pillar.png',
  'subpkg_assets/images/pieces/special_gold_tile.png',
  'subpkg_assets/images/pieces/special_frozen_overlay.png',
  'subpkg_assets/images/pieces/special_chain_overlay.png',
  // Theme 2 (Oak Tabletop) & Theme 3 (Sunny Harbor) + Harbor Morph Pieces
  'subpkg_skins/images/themes/oak/home_bg.jpg',
  'subpkg_skins/images/themes/oak/game_bg.jpg',
  'subpkg_skins/images/themes/oak/board_frame.png',
  'subpkg_skins/images/themes/oak/cell_light.png',
  'subpkg_skins/images/themes/oak/cell_tint.png',
  'subpkg_skins/images/themes/harbor/home_bg.jpg',
  'subpkg_skins/images/themes/harbor/game_bg.jpg',
  'subpkg_skins/images/themes/harbor/board_frame.png',
  'subpkg_skins/images/themes/harbor/cell_light.png',
  'subpkg_skins/images/themes/harbor/cell_tint.png',
  'subpkg_skins/images/themes/harbor/preview_boat.png',
  'subpkg_skins/images/pieces/harbor_morph_sheet.png',
  // Modern 3D Trophy Podium Leaderboard assets (v1.1.2)
  'subpkg_assets/images/avatar_default.png',
  'subpkg_assets/images/orb_skins_sheet.png',
  'subpkg_assets/images/tutorial_hand_pointer.png',
  'subpkg_rank/images/rank_modern_bg.jpg',
  'subpkg_rank/images/rank_podium_stage_3d.png',
];

export async function preloadImageAssets(
  onProgress?: (loaded: number, total: number, path: string) => void,
): Promise<void> {
  const uniqueAssets = Array.from(new Set(IMAGE_ASSETS));
  let loaded = 0;
  let cursor = 0;
  const concurrency = 6;

  const loadNext = async (): Promise<void> => {
    const path = uniqueAssets[cursor];
    cursor += 1;
    if (!path) return;

    await loadImageTexture(path);
    loaded += 1;
    onProgress?.(loaded, uniqueAssets.length, path);
    await loadNext();
  };

  await Promise.all(Array.from({ length: concurrency }, () => loadNext()));
}
