# 彩珠五连 竖版视频封面（3 张玩法向）

规格（微信小游戏宣传视频封面）：**1080×1920**，JPG，**< 500 KB**，9:16。后台若写「竖版游戏: 1920×1080」是宽高写反。

流程：

1. Gemini 出 **9:16 / 2K** 无字玩法底图（禁止模型写汉字、Logo、数字、HUD 文案）。
2. 后期叠官方 Logo：`minigame/subpkg_assets/images/home_title_cz5.png`（「彩珠五连」），靠上居中，背后浅金柔光。
3. `export_wechat_promo.py --type video_cover --no-text` 裁切压缩到合规尺寸。

落盘：原图 `game_assets/caizhu-rosa/推广/video_cover/raw/`；叠 Logo 母版 `.../overlay/`；终稿 `.../推广/conformed/video_cover_*_1080x1920.jpg`。

本轮终稿（Gemini NB2 9:16/2K + 官方 `home_title_cz5.png`）：

| 终稿 | 尺寸 / 体积 | 底图 |
|------|-------------|------|
| `推广/conformed/video_cover_01_five_line_1080x1920.jpg` | 1080×1920 / 411 KB | `raw/video_cover_01_five_line_v3.png`（已拒审，外框+预览 HUD） |
| `推广/conformed/video_cover_01_five_line_v4_1080x1920.jpg` | 1080×1920 / 375 KB | `raw/video_cover_01_five_line_v4.png`（满版无框五连重做） |
| `推广/conformed/video_cover_02_props_burst_1080x1920.jpg` | 1080×1920 / 459 KB | `raw/video_cover_02_props_burst_v1.png` |
| `推广/conformed/video_cover_03_level_stars_1080x1920.jpg` | 1080×1920 / 377 KB | `raw/video_cover_03_level_stars_v1.png` |

三张主题对应真实玩法：

| 文件 | 玩法钩子 |
|------|----------|
| `video_cover_01_five_line` | 9×9 棋盘、同色五连、下一步三珠预览 |
| `video_cover_02_props_burst` | 同色爆破 / 十字清场 / 万能预备 |
| `video_cover_03_level_stars` | 闯关三星、剩余步数沙漏、棋盘走位 |

分条提示词见 `promo_wechat_video_cover_split/`。
