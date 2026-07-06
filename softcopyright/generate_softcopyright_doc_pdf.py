#!/usr/bin/env python3
"""
软件著作权登记 - 文档鉴别材料（设计说明书）PDF 生成工具
====================================================
严格按中国版权保护中心常用提交要求:
  1. A4 纸张, 纵向
  2. 页眉左侧: 软件全称 + 版本号 (与申请表完全一致)
  3. 页眉右侧: 阿拉伯数字连续页码
  4. 页脚: 申请人名称
  5. 每页不少于 30 行 (有图除外)
  6. 不足 60 页全部提交, 超过 60 页取前 30 页 + 后 30 页
  7. 文档类型: 设计说明书
  8. 截图缺失时生成占位框, 后续补图后重跑脚本即可替换
"""

import warnings
from pathlib import Path

from fpdf import FPDF
from fpdf.enums import WrapMode
from PIL import Image

warnings.filterwarnings("ignore", category=DeprecationWarning)

# ======================= 配置区 =======================

ROOT = Path(__file__).resolve().parents[1]
SOFTCOPYRIGHT_DIR = ROOT / 'softcopyright'
OUTPUT = SOFTCOPYRIGHT_DIR / '软著文档-彩珠五连-V1.0.0.pdf'

SOFTWARE_FULL_NAME = '深圳幸运呱科技有限公司彩珠五连小游戏软件'
SOFTWARE_VERSION = 'V1.0.0'
APPLICANT_NAME = '深圳幸运呱科技有限公司'

SONGTI_PATH = '/System/Library/Fonts/Supplemental/Songti.ttc'

BODY_FONT_SIZE = 10.5
H1_FONT_SIZE = 16
H2_FONT_SIZE = 14
H3_FONT_SIZE = 12
CODE_FONT_SIZE = 9
HEADER_FONT_SIZE = 10
FOOTER_FONT_SIZE = 9

LINE_HEIGHT = 6.5
CODE_LINE_HEIGHT = 5.0
H1_LINE_HEIGHT = 10
H2_LINE_HEIGHT = 8.5
H3_LINE_HEIGHT = 7.5

LEFT_MARGIN = 25
RIGHT_MARGIN = 20
TOP_MARGIN = 15
BOTTOM_MARGIN = 15

PAGE_W = 210
PAGE_H = 297
CONTENT_W = PAGE_W - LEFT_MARGIN - RIGHT_MARGIN
CONTENT_TOP = TOP_MARGIN + 10
HEADER_TEXT = f'{SOFTWARE_FULL_NAME} {SOFTWARE_VERSION} 设计说明书'

PICS_DIR = SOFTCOPYRIGHT_DIR / 'pics'

# (文件名, 图注, 截图要求说明) — 按版署补正要求编排全流程截图
PIC_SPECS = [
    ('11.jpg', '图1  启动加载界面与健康游戏忠告', '展示"彩珠五连"游戏名称、加载进度及底部健康游戏忠告全文。'),
    ('12.jpg', '图2  游戏主界面 - 彩珠五连标题与功能入口', '展示带游戏名称的主界面、开始闯关、经典模式及排行榜/皮肤/设置/福利入口。'),
    ('16.jpg', '图3  关卡选择界面(第1-15关) - 章节进度与星级', '展示关卡挑战地图、已通关星级和关卡解锁状态。'),
    ('25.jpg', '图4  关卡选择界面(第16-30关) - 后续章节', '展示后续关卡章节、翻页导航和总星级统计。'),
    ('17.jpg', '图5  关卡教学 - 五连消除规则说明', '展示第1关欢迎弹窗，说明横竖斜五连消除规则。'),
    ('18.jpg', '图6  新手引导 - 下一步珠子预览', '展示"下一步"预览区及本回合珠子落子规则说明。'),
    ('19.jpg', '图7  新手引导 - 点击放置珠子', '展示点击高亮珠子进行放置的操作引导。'),
    ('20.jpg', '图8  新手引导 - 移动珠子形成五连', '展示点击空格移动珠子并完成五连消除的操作引导。'),
    ('03_level_game.jpg', '图9  关卡对战界面 - 棋盘、得分与道具栏', '展示关卡进行中画面，含目标分数、剩余步数、棋盘和道具栏。'),
    ('04_level_complete.jpg', '图10 关卡通关界面 - 星级评价与下一关', '展示通关成功弹窗、得分、星级和下一关按钮。'),
    ('05_level_fail.jpg', '图11 关卡失败界面 - 复活与重试', '展示挑战失败弹窗、看广告复活、重试和返回操作。'),
    ('22.jpg', '图12 道具系统 - 同色爆破', '展示同色爆破道具说明及看广告使用入口。'),
    ('23.jpg', '图13 道具系统 - 十字清场', '展示十字清场道具说明及使用规则。'),
    ('24.jpg', '图14 道具系统 - 万能预备', '展示万能预备道具说明及使用规则。'),
    ('13.jpg', '图15 经典模式 - 开局界面', '展示经典模式开局画面，含当前得分、最高分和下一步预览。'),
    ('14.jpg', '图16 经典模式 - 消除进行中', '展示经典模式棋盘消除进行中的画面。'),
    ('31.jpg', '图17 经典模式结束 - 本局得分与再来一局', '展示经典模式游戏结束弹窗、本局得分和最高记录。'),
    ('15.jpg', '图18 经典模式 - 离开确认', '展示经典模式中途离开确认弹窗及重来/返回/继续选项。'),
    ('26.jpg', '图19 排行榜 - 经典模式全服排名', '展示经典版排行榜、全服/好友切换和前三名展示。'),
    ('27.jpg', '图20 排行榜 - 关卡模式星级排名', '展示关卡版排行榜及星级累计排名。'),
    ('28.jpg', '图21 皮肤系统 - 全部棋子皮肤形象', '展示全部可解锁棋子皮肤及使用/解锁状态。'),
    ('29.jpg', '图22 皮肤系统 - 全部对局背景', '展示全部可解锁对局背景及解锁条件。'),
    ('30.jpg', '图23 设置界面 - 音频开关与用户标识', '展示音乐/音效开关及用户标识复制功能。'),
]


class DocPDF(FPDF):
    def __init__(self):
        super().__init__(orientation='P', unit='mm', format='A4')
        self.set_left_margin(LEFT_MARGIN)
        self.set_right_margin(RIGHT_MARGIN)
        self.set_top_margin(CONTENT_TOP)
        self.set_auto_page_break(auto=True, margin=BOTTOM_MARGIN + 10)

    def header(self):
        self.set_font('Songti', '', HEADER_FONT_SIZE)
        self.set_text_color(0, 0, 0)
        self.set_xy(LEFT_MARGIN, TOP_MARGIN)
        self.cell(0, 6, HEADER_TEXT, new_x="LEFT", new_y="TOP")
        page_str = str(self.page_no())
        tw = self.get_string_width(page_str)
        self.set_xy(PAGE_W - RIGHT_MARGIN - tw, TOP_MARGIN)
        self.cell(tw, 6, page_str, new_x="LEFT", new_y="TOP")
        line_y = TOP_MARGIN + 7
        self.set_draw_color(0, 0, 0)
        self.set_line_width(0.4)
        self.line(LEFT_MARGIN, line_y, PAGE_W - RIGHT_MARGIN, line_y)
        self.set_y(CONTENT_TOP)

    def footer(self):
        self.set_xy(LEFT_MARGIN, PAGE_H - BOTTOM_MARGIN)
        self.set_font('Songti', '', FOOTER_FONT_SIZE)
        self.set_text_color(0, 0, 0)
        self.cell(CONTENT_W, 5, APPLICANT_NAME, align='C')

    def check_page_break(self, h):
        if self.get_y() + h > PAGE_H - BOTTOM_MARGIN - 10:
            self.add_page()

    def write_h1(self, text):
        self.check_page_break(H1_LINE_HEIGHT + 4)
        self.ln(4)
        self.set_font('Songti', '', H1_FONT_SIZE)
        self.set_text_color(0, 0, 0)
        self.set_x(LEFT_MARGIN)
        self.cell(CONTENT_W, H1_LINE_HEIGHT, safe_text(text), new_x="LMARGIN", new_y="NEXT")
        self.ln(2)

    def write_h2(self, text):
        self.check_page_break(H2_LINE_HEIGHT + 3)
        self.ln(3)
        self.set_font('Songti', '', H2_FONT_SIZE)
        self.set_text_color(0, 0, 0)
        self.set_x(LEFT_MARGIN)
        self.cell(CONTENT_W, H2_LINE_HEIGHT, safe_text(text), new_x="LMARGIN", new_y="NEXT")
        self.ln(1.5)

    def write_h3(self, text):
        self.check_page_break(H3_LINE_HEIGHT + 2)
        self.ln(2)
        self.set_font('Songti', '', H3_FONT_SIZE)
        self.set_text_color(0, 0, 0)
        self.set_x(LEFT_MARGIN)
        self.cell(CONTENT_W, H3_LINE_HEIGHT, safe_text(text), new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def write_body(self, text, indent=0):
        self.set_font('Songti', '', BODY_FONT_SIZE)
        self.set_text_color(30, 30, 30)
        self.set_x(LEFT_MARGIN + indent)
        self.multi_cell(CONTENT_W - indent, LINE_HEIGHT, safe_text(text), new_x="LMARGIN", new_y="NEXT", wrapmode=WrapMode.CHAR)

    def write_bullet(self, text, level=0):
        indent = 4 + level * 4
        bullet = '  ' * level + ('- ' if level > 0 else '* ')
        self.write_body(bullet + text, indent=indent)

    def write_code_block(self, lines):
        self.ln(1)
        self.set_font('Songti', '', CODE_FONT_SIZE)
        self.set_text_color(40, 40, 40)
        for line in lines:
            self.check_page_break(CODE_LINE_HEIGHT)
            self.set_fill_color(245, 245, 245)
            self.set_x(LEFT_MARGIN + 4)
            self.cell(CONTENT_W - 4, CODE_LINE_HEIGHT, safe_text(line.replace('\t', '    ')), fill=True, new_x="LMARGIN", new_y="NEXT")
        self.ln(1)

    def write_table_auto(self, headers, rows, col_widths=None):
        self.ln(1)
        if col_widths is None:
            col_widths = [CONTENT_W / len(headers)] * len(headers)
        self.set_font('Songti', '', BODY_FONT_SIZE)
        self.set_fill_color(230, 230, 230)
        self.set_text_color(0, 0, 0)
        cx = LEFT_MARGIN
        for i, h in enumerate(headers):
            self.set_x(cx)
            self.cell(col_widths[i], LINE_HEIGHT, safe_text(h), border=1, fill=True, new_x="LEFT", new_y="TOP")
            cx += col_widths[i]
        self.ln(LINE_HEIGHT)
        self.set_fill_color(255, 255, 255)
        self.set_text_color(30, 30, 30)
        for row in rows:
            self.check_page_break(LINE_HEIGHT)
            cx = LEFT_MARGIN
            for i, cell in enumerate(row):
                self.set_x(cx)
                self.cell(col_widths[i], LINE_HEIGHT, safe_text(str(cell)), border=1, new_x="LEFT", new_y="TOP")
                cx += col_widths[i]
            self.ln(LINE_HEIGHT)
        self.ln(1)

    def write_image_or_placeholder(self, filename, caption, requirement, max_h=95):
        img_path = resolve_pic(filename)
        if img_path.exists():
            self.write_image(img_path, caption, max_h=max_h)
            return
        self.write_placeholder(filename, caption, requirement)

    def write_image(self, img_path, caption='', max_h=95):
        img = Image.open(img_path)
        iw, ih = img.size
        max_w = CONTENT_W * 0.48
        ratio = min(max_w / iw, max_h / ih)
        draw_w = iw * ratio
        draw_h = ih * ratio
        total_h = draw_h + 18
        self.check_page_break(total_h)
        self.ln(3)
        x = LEFT_MARGIN + (CONTENT_W - draw_w) / 2
        self.image(str(img_path), x=x, y=self.get_y(), w=draw_w, h=draw_h)
        self.set_y(self.get_y() + draw_h + 2)
        self.write_caption(caption)
        self.ln(3)

    def write_placeholder(self, filename, caption, requirement):
        box_w = CONTENT_W * 0.62
        box_h = 72
        self.check_page_break(box_h + 20)
        self.ln(3)
        x = LEFT_MARGIN + (CONTENT_W - box_w) / 2
        y = self.get_y()
        self.set_draw_color(150, 150, 150)
        self.set_line_width(0.4)
        self.rect(x, y, box_w, box_h)
        self.set_fill_color(245, 245, 245)
        self.rect(x + 1, y + 1, box_w - 2, box_h - 2, style='F')
        self.set_font('Songti', '', 11)
        self.set_text_color(80, 80, 80)
        self.set_xy(x + 4, y + 10)
        self.multi_cell(box_w - 8, 6, safe_text(f'截图占位: {filename}'), align='C', wrapmode=WrapMode.CHAR)
        self.set_font('Songti', '', 9)
        self.set_xy(x + 8, y + 28)
        self.multi_cell(box_w - 16, 5.5, safe_text(requirement), align='C', wrapmode=WrapMode.CHAR)
        self.set_y(y + box_h + 2)
        self.write_caption(caption)
        self.ln(3)

    def write_caption(self, caption):
        if not caption:
            return
        self.set_font('Songti', '', 9)
        self.set_text_color(100, 100, 100)
        self.set_x(LEFT_MARGIN)
        self.cell(CONTENT_W, 5, safe_text(caption), align='C', new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(30, 30, 30)

    def write_spacer(self, h=3):
        self.ln(h)


def safe_text(text):
    replacements = {
        '→': '->', '←': '<-', '↑': '^', '↓': 'v',
        '✅': '[OK]', '⚠': '[!]', '★': '*', '…': '...', '—': '-',
        '"': '"', '"': '"',
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    return ''.join(c if ord(c) <= 0xFFFF else '?' for c in text)


def resolve_pic(filename):
    path = PICS_DIR / filename
    if path.exists():
        return path
    stem = Path(filename).stem
    for ext in ('.jpg', '.jpeg', '.png', '.JPG', '.PNG'):
        alt = PICS_DIR / f'{stem}{ext}'
        if alt.exists():
            return alt
    return path


def pic(filename):
    for item in PIC_SPECS:
        if item[0] == filename:
            return item
    raise KeyError(filename)


def show_pic(pdf, filename):
    name, caption, requirement = pic(filename)
    pdf.write_image_or_placeholder(name, caption, requirement)


def write_document(pdf):
    pdf.add_page()
    pdf.write_h1('目  录')
    for item in [
        '一、引言',
        '    1.1 编写目的',
        '    1.2 软件概述',
        '    1.3 主要特点',
        '    1.4 运行环境',
        '    1.5 术语与缩略语',
        '二、游戏全流程说明',
        '    2.1 启动与健康游戏忠告',
        '    2.2 游戏主界面',
        '    2.3 关卡闯关玩法流程',
        '    2.4 经典模式玩法流程',
        '    2.5 道具辅助系统',
        '    2.6 排行榜系统',
        '    2.7 皮肤系统',
        '    2.8 设置与福利系统',
        '三、游戏角色与元素说明',
        '四、可进入场景一览',
        '五、游戏操作方法',
        '六、软件总体设计',
        '    6.1 软件需求概括',
        '    6.2 总体架构设计',
        '    6.3 模块划分与关系',
        '    6.4 场景系统设计',
        '七、核心模块详细设计',
        '    7.1 游戏入口模块',
        '    7.2 场景管理模块',
        '    7.3 棋盘与消除模块',
        '    7.4 关卡闯关模式模块',
        '    7.5 经典无尽模式模块',
        '    7.6 道具、皮肤与排行榜模块',
        '    7.7 云同步与数据上报模块',
        '八、数据结构设计',
        '九、数据接口设计',
        '十、出错处理设计',
        '十一、性能优化设计',
    ]:
        pdf.write_body(item)

    # ==================== 一、引言 ====================
    pdf.write_h1('一、引言')
    pdf.write_h2('1.1 编写目的')
    pdf.write_body(
        '编写本设计说明书是软件开发过程的重要组成部分。本文档旨在详细描述'
        '深圳幸运呱科技有限公司彩珠五连小游戏软件(以下简称"本软件")的软件架构设计、'
        '核心模块设计、数据结构设计、接口设计及出错处理设计, 为软件著作权登记提供技术性文档依据。'
    )
    pdf.write_body(
        '同时, 本文档以图文结合方式介绍游戏从启动到结束的完整游玩流程, 涵盖健康游戏忠告、主界面、'
        '全部角色形象、全部可进入场景、全部可体验系统及游戏操作方法。'
        '本文档面向软件著作权审查人员, 全面展示本软件的技术架构、设计思路和实现方案, '
        '证明本软件为独立开发的原创作品。'
    )

    pdf.write_h2('1.2 软件概述')
    pdf.write_body(
        '彩珠五连是一款基于微信小游戏平台的休闲益智类连线消除游戏。玩家在 9x9 棋盘上每回合放置三颗彩色珠子, '
        '通过横、竖、斜任意方向形成五连或以上同色连线进行消除并得分。游戏提供关卡闯关和经典无尽两种核心玩法, '
        '并配套道具辅助、皮肤换装、排行榜竞技、云端存档和福利奖励等系统。'
    )

    pdf.write_h2('1.3 主要特点')
    for feature in [
        '双模式玩法: 关卡闯关模式含 30 关章节进度与三星评价; 经典无尽模式挑战历史最高分',
        '五连消除核心: 横、竖、斜任意方向同色五连即可消除得分, 支持连锁消除',
        '新手教学引导: 首关提供分步图文教学, 引导玩家掌握放置、移动和五连消除操作',
        '三种局内道具: 同色爆破、十字清场、万能预备, 每局可通过观看激励视频各使用一次',
        '丰富皮肤系统: 9 套棋子皮肤和 9 套对局背景, 通过闯关、得分、看广告等方式解锁',
        '双榜竞技排行: 经典模式按得分排名, 关卡模式按累计星级排名, 支持全服榜与好友榜',
        '七色基础珠子与多种特殊珠子: 随关卡推进逐步解锁颜色与特殊棋子, 增加策略深度',
        '云端存档同步: 关卡进度、经典最高分、皮肤选择和设置自动保存并可云端同步',
    ]:
        pdf.write_bullet(feature)

    pdf.write_h2('1.4 运行环境')
    pdf.write_table_auto(
        ['项目', '要求'],
        [
            ['运行平台', '微信小游戏'],
            ['操作系统', 'iOS 10.0及以上 / Android 5.0及以上'],
            ['微信版本', '微信客户端 6.7.2 及以上'],
            ['屏幕方向', '竖屏(Portrait)'],
            ['开发语言', 'TypeScript / JavaScript (ES6+)'],
            ['渲染技术', 'PixiJS + WebGL/Canvas'],
            ['构建工具', 'Vite'],
            ['云服务', 'CloudBase 云函数 caizhu-api'],
            ['网络要求', '核心玩法可本地运行, 云同步、排行榜、数据上报需要网络连接'],
        ],
        col_widths=[40, CONTENT_W - 40],
    )

    pdf.write_h2('1.5 术语与缩略语')
    pdf.write_table_auto(
        ['术语/缩略语', '含义说明'],
        [
            ['五连', '棋盘上连续五颗或以上同色珠子形成的可消除连线'],
            ['预览区', '显示下一批待放置珠子的区域, 帮助玩家提前规划'],
            ['经典模式', '无固定关卡终点, 以尽可能高的得分为目标的持续挑战玩法'],
            ['关卡模式', '按 LevelConfig 配置目标分数、时间和特殊规则的闯关玩法'],
            ['PixiJS', '用于小游戏渲染的 2D WebGL 渲染引擎'],
            ['Scene', '游戏场景, 负责独立界面生命周期、渲染和输入处理'],
            ['DPR', 'Device Pixel Ratio, 设备像素比'],
            ['SDK', 'Software Development Kit, 软件开发工具包'],
            ['API', 'Application Programming Interface, 应用程序接口'],
        ],
        col_widths=[35, CONTENT_W - 35],
    )

    # ==================== 二、游戏全流程 ====================
    pdf.write_h1('二、游戏全流程说明')
    pdf.write_body(
        '以下按玩家实际游玩顺序, 图文介绍从打开游戏到结束一局的完整流程。'
        '玩家启动游戏后依次经历: 加载与健康忠告 -> 主界面 -> 选择玩法 -> 对局 -> 结算 -> 返回主界面或继续挑战。'
    )

    pdf.write_h2('2.1 启动与健康游戏忠告')
    pdf.write_body(
        '玩家在微信中打开"彩珠五连"小游戏后, 首先进入加载界面。界面顶部显示游戏名称"彩珠五连", '
        '中央展示 9x9 棋盘与五连消除玩法示意动画, 底部显示加载进度。'
        '界面最下方展示国家要求的健康游戏忠告全文, 内容如下:'
    )
    for line in [
        '抵制不良游戏, 拒绝盗版游戏。',
        '注意自我保护, 谨防受骗上当。',
        '适度游戏益脑, 沉迷游戏伤身。',
        '合理安排时间, 享受健康生活。',
    ]:
        pdf.write_bullet(line)
    pdf.write_body('资源加载完成后自动进入游戏主界面。')
    show_pic(pdf, '11.jpg')

    pdf.write_h2('2.2 游戏主界面')
    pdf.write_body(
        '加载完成后进入游戏主界面。界面顶部醒目展示游戏名称"彩珠五连", 中央提供两个核心玩法入口:'
    )
    pdf.write_bullet('开始闯关: 进入关卡挑战模式, 按章节逐关推进')
    pdf.write_bullet('经典模式: 进入无尽得分挑战, 追求历史最高分')
    pdf.write_body('界面底部提供四个功能入口:')
    pdf.write_bullet('排行榜: 查看经典模式和关卡模式的排名')
    pdf.write_bullet('皮肤: 切换棋子皮肤和对局背景')
    pdf.write_bullet('设置: 调节背景音乐和音效开关')
    pdf.write_bullet('福利: 领取每日奖励和任务福利')
    show_pic(pdf, '12.jpg')

    pdf.write_h2('2.3 关卡闯关玩法流程')
    pdf.write_h3('2.3.1 选择关卡')
    pdf.write_body(
        '点击主界面"开始闯关"进入关卡选择界面。界面以海底主题地图展示 30 个关卡节点, '
        '玩家沿紫色路径逐关推进。每个已通关关卡下方显示 1-3 颗黄色星级, 表示通关评价。'
        '界面右上角显示累计获得的总星级数。玩家可通过左右翻页按钮切换第 1-15 关和第 16-30 关两个章节。'
    )
    show_pic(pdf, '16.jpg')
    show_pic(pdf, '25.jpg')

    pdf.write_h3('2.3.2 新手教学引导')
    pdf.write_body(
        '进入第 1 关后, 系统依次弹出教学引导, 帮助玩家掌握核心玩法:'
    )
    pdf.write_bullet('欢迎弹窗: 介绍横、竖、斜任意方向同色 5 连即可消除得分')
    pdf.write_bullet('预览教学: 说明"下一步"区域显示本回合待放置的三颗珠子, 若本回合无消除则随机落到棋盘')
    pdf.write_bullet('放置教学: 引导玩家点击高亮的珠子')
    pdf.write_bullet('移动教学: 引导玩家点击目标空格, 将珠子移过去形成五连消除')
    pdf.write_bullet('规则确认: 提示横、竖、斜方向均可五连消除, 点击"开始玩"进入正式对局')
    for key in ['17.jpg', '18.jpg', '19.jpg', '20.jpg']:
        show_pic(pdf, key)

    pdf.write_h3('2.3.3 关卡对战')
    pdf.write_body(
        '教学结束后进入关卡对战界面。顶部显示当前关卡号、当前分数、三星目标分数线和剩余步数。'
        '中央为 9x9 棋盘, 玩家每回合从"下一步"预览区取三颗珠子放置到空格。'
        '形成五连或以上同色连线时自动消除并得分, 支持连锁消除。底部道具栏提供三种局内辅助道具。'
        '当分数达到通关线且步数未耗尽时判定通关; 步数耗尽未达目标则判定失败。'
    )
    show_pic(pdf, '03_level_game.jpg')

    pdf.write_h3('2.3.4 通关与失败结算')
    pdf.write_body('通关成功时弹出通关界面, 展示本关得分、获得星级(1-3 星)、解锁内容和"下一关"按钮。')
    show_pic(pdf, '04_level_complete.jpg')
    pdf.write_body(
        '挑战失败时弹出失败界面, 提供"看广告复活"(恢复步数继续挑战)、"重试本关"和"返回"操作。'
    )
    show_pic(pdf, '05_level_fail.jpg')
    pdf.write_body(
        '通关后点击"下一关"继续挑战, 或返回关卡选择界面。全部 30 关通关后可在关卡排行榜查看星级排名。'
    )

    pdf.write_h2('2.4 经典模式玩法流程')
    pdf.write_body(
        '返回主界面点击"经典模式"进入无尽得分挑战。与关卡模式不同, 经典模式无固定关卡终点和步数限制, '
        '玩家持续放置珠子并通过五连消除累积得分, 直至棋盘无可放置位置时自动结束。'
    )
    pdf.write_body('经典模式界面顶部显示当前得分、历史最高分和下一步珠子预览。')
    show_pic(pdf, '13.jpg')
    pdf.write_body('对局进行中, 玩家不断放置珠子、触发消除和连锁, 得分持续增长。')
    show_pic(pdf, '14.jpg')
    pdf.write_body(
        '对局结束时弹出"游戏结束"界面, 展示本局得分和历史最高记录。若本局得分超过最高记录则刷新纪录。'
        '玩家可点击"再来一局"立即开始新一局, 或点击返回按钮回到主界面。'
    )
    show_pic(pdf, '31.jpg')
    pdf.write_body(
        '对局中途点击返回按钮时, 弹出"确认离开"界面, 提供"重来一局"、"返回首页"和"继续游戏"三个选项。'
    )
    show_pic(pdf, '15.jpg')

    pdf.write_h2('2.5 道具辅助系统')
    pdf.write_body(
        '关卡模式和经典模式底部均提供三种局内辅助道具, 每局各限用一次, 通过观看激励视频广告后立即可用:'
    )
    pdf.write_bullet('同色爆破: 随机选中棋盘上一种颜色, 消除该颜色的全部珠子')
    pdf.write_bullet('十字清场: 点击任意格子, 消除该格子所在横排和竖排的所有珠子')
    pdf.write_bullet('万能预备: 将下一轮待出现的珠子全部变为万能珠, 万能珠可与任意颜色组成五连')
    for key in ['22.jpg', '23.jpg', '24.jpg']:
        show_pic(pdf, key)

    pdf.write_h2('2.6 排行榜系统')
    pdf.write_body(
        '主界面点击"排行榜"进入排名界面。排行榜分两个版本:'
    )
    pdf.write_bullet('经典版: 按经典模式最高得分排名, 展示全服榜和好友榜')
    pdf.write_bullet('关卡版: 按关卡模式累计获得星级排名, 展示全服榜和好友榜')
    pdf.write_body(
        '界面顶部展示前三名玩家的头像、昵称和成绩, 下方列表展示第 4 名及以后的排名。'
        '底部固定显示当前玩家自己的排名。首次进入可授权使用微信昵称和头像参与排名。'
    )
    show_pic(pdf, '26.jpg')
    show_pic(pdf, '27.jpg')

    pdf.write_h2('2.7 皮肤系统')
    pdf.write_body(
        '主界面点击"皮肤"进入皮肤选择界面, 分"棋子皮肤"和"对局背景"两个标签页:'
    )
    pdf.write_h3('棋子皮肤')
    pdf.write_body('提供 9 套棋子皮肤, 每套包含红、黄、蓝、绿、紫、橙、青七色珠子的不同外观风格:')
    pdf.write_table_auto(
        ['皮肤名称', '解锁条件'],
        [
            ['经典玻璃', '默认皮肤'],
            ['果冻弹珠', '经典模式得分达 300 分'],
            ['宝石璀璨', '通关第 8 关'],
            ['糖果缤纷', '观看广告解锁'],
            ['海洋之声', '通关第 15 关'],
            ['星河流光', '通关第 22 关'],
            ['冰晶雪花', '经典模式得分达 1000 分'],
            ['花漾琉璃', '通关第 28 关'],
            ['熔岩能量', '后续活动解锁'],
        ],
        col_widths=[35, CONTENT_W - 35],
    )
    show_pic(pdf, '28.jpg')

    pdf.write_h3('对局背景')
    pdf.write_body('提供 9 套对局背景, 可自定义经典模式和关卡模式的棋盘背景风格:')
    pdf.write_table_auto(
        ['背景名称', '解锁条件'],
        [
            ['默认背景', '默认可用'],
            ['碧蓝波纹', '通关第 5 关'],
            ['星辉流线', '通关第 12 关'],
            ['水晶潮汐', '经典模式得分达 800 分'],
            ['霓虹泡泡', '通关第 18 关'],
            ['翠绿光流', '观看广告解锁'],
            ['暖橙浪花', '经典模式得分达 1500 分'],
            ['棱镜轨道', '观看广告解锁'],
            ['极光浪影', '后续活动解锁'],
        ],
        col_widths=[35, CONTENT_W - 35],
    )
    show_pic(pdf, '29.jpg')

    pdf.write_h2('2.8 设置与福利系统')
    pdf.write_body(
        '主界面点击"设置"打开设置弹窗, 提供以下功能:'
    )
    pdf.write_bullet('音乐开关: 控制背景音乐播放')
    pdf.write_bullet('音效开关: 控制点击、消除等操作音效')
    pdf.write_bullet('用户标识: 显示游戏 usrid, 可复制用于客服反馈')
    show_pic(pdf, '30.jpg')
    pdf.write_body(
        '主界面点击"福利"可进入福利中心, 领取每日签到奖励、完成每日任务获取道具和奖励。'
        '福利系统与关卡进度和经典模式成绩联动, 鼓励玩家持续游玩。'
    )

    # ==================== 三、角色与元素 ====================
    pdf.write_h1('三、游戏角色与元素说明')
    pdf.write_body(
        '本软件以彩色珠子为核心游戏元素(角色形象), 玩家在棋盘上操作各类珠子完成消除。'
        '珠子分为基础七色珠子和特殊珠子两大类。'
    )
    pdf.write_h2('3.1 基础七色珠子')
    pdf.write_table_auto(
        ['颜色', '说明', '解锁时机'],
        [
            ['红色', '基础颜色, 可与同色珠子组成五连', '第 1 关即出现'],
            ['黄色', '基础颜色', '第 1 关即出现'],
            ['蓝色', '基础颜色', '第 1 关即出现'],
            ['绿色', '扩展颜色', '第 2 关解锁'],
            ['紫色', '扩展颜色', '第 3 关解锁'],
            ['橙色', '扩展颜色', '第 4 关解锁'],
            ['青色', '扩展颜色', '第 5 关解锁, 七色齐登场'],
        ],
        col_widths=[18, 55, CONTENT_W - 73],
    )
    pdf.write_body('每颗珠子均有 9 种不同皮肤外观(见 2.7 节皮肤系统), 玩家可自由切换视觉风格。')

    pdf.write_h2('3.2 特殊珠子')
    pdf.write_table_auto(
        ['特殊珠子', '外观特征', '功能说明', '出现关卡'],
        [
            ['万能珠', '彩虹色光泽', '可与任意颜色组成五连消除', '第 6 关起概率出现'],
            ['炸弹珠', '带爆炸纹路', '消除时引爆周围格子', '第 7 关起概率出现'],
            ['冰冻珠', '冰晶包裹外观', '需先消除相邻珠子才能解冻', '第 8 关起概率出现'],
            ['连锁珠', '闪电纹路', '消除后触发额外连锁得分', '第 9 关起概率出现'],
            ['障碍块', '灰色方块', '不可放置珠子的障碍格', '第 10 关起出现'],
        ],
        col_widths=[22, 28, 55, CONTENT_W - 105],
    )

    # ==================== 四、场景一览 ====================
    pdf.write_h1('四、可进入场景一览')
    pdf.write_body('本软件共包含以下 7 个可进入场景, 玩家通过主界面和功能按钮在各场景间切换:')
    pdf.write_table_auto(
        ['场景名称', '进入方式', '场景功能', '对应截图'],
        [
            ['加载场景', '启动游戏自动进入', '展示游戏名称、加载进度和健康忠告', '图1'],
            ['主界面场景', '加载完成自动进入', '游戏名称、玩法入口和功能导航', '图2'],
            ['关卡选择场景', '主界面-开始闯关', '30 关章节地图、星级和解锁状态', '图3、图4'],
            ['关卡对战场景', '关卡选择-点击关卡', '9x9 棋盘对战、教学、道具和结算', '图5-11'],
            ['经典模式场景', '主界面-经典模式', '无尽得分挑战、离开确认和结束结算', '图15-18'],
            ['排行榜场景', '主界面-排行榜', '经典榜和关卡榜、全服和好友排名', '图19、图20'],
            ['皮肤场景', '主界面-皮肤', '棋子皮肤和对局背景选择与预览', '图21、图22'],
        ],
        col_widths=[28, 32, 58, CONTENT_W - 118],
    )
    pdf.write_body('此外, 设置弹窗和福利中心以覆盖层形式叠加在主界面或对战场景之上, 不改变底层场景。')

    # ==================== 五、操作方法 ====================
    pdf.write_h1('五、游戏操作方法')
    pdf.write_h2('5.1 基本操作')
    pdf.write_body('本游戏所有操作通过触摸屏点击完成, 无需键盘或手柄。核心操作如下:')
    for step in [
        '放置珠子: 在"下一步"预览区显示的三颗珠子中, 依次点击棋盘上的空格完成放置',
        '移动珠子(教学/特定模式): 点击已有珠子, 再点击目标空格完成移动',
        '使用道具: 点击底部道具栏图标, 观看广告后按提示点击棋盘使用',
        '场景导航: 点击界面按钮在各场景间切换; 左上角返回按钮回到上一级',
        '弹窗操作: 点击弹窗内按钮(知道了/继续/下一关/再来一局等)推进流程',
    ]:
        pdf.write_bullet(step)

    pdf.write_h2('5.2 得分与消除规则')
    for rule in [
        '五连消除: 横、竖、斜任意方向连续五颗或以上同色珠子形成连线时自动消除',
        '消除得分: 每消除一颗珠子获得基础分, 连消越多得分越高',
        '连锁消除: 一次消除后若产生新的五连, 自动触发连锁并额外加分',
        '珠子补充: 若本回合放置后未产生消除, "下一步"的三颗珠子随机落到空格',
        '游戏结束(经典): 棋盘满且无可放置位置时自动结束并展示得分',
    ]:
        pdf.write_bullet(rule)

    pdf.write_h2('5.3 关卡目标与星级')
    for rule in [
        '通关条件: 在剩余步数内达到关卡目标分数即通关',
        '三星评价: 达到三个分数阈值分别获得 1 星、2 星、3 星',
        '失败条件: 步数耗尽未达目标分数则挑战失败, 可选择复活或重试',
        '关卡推进: 通关当前关卡后解锁下一关, 关卡选择界面实时更新星级',
    ]:
        pdf.write_bullet(rule)

    # ==================== 六、软件总体设计 ====================
    pdf.write_h1('六、软件总体设计')
    pdf.write_h2('6.1 软件需求概括')
    pdf.write_body(
        '本软件采用模块化的软件设计方法, 以微信小游戏框架为基础平台, 使用 TypeScript 编写核心逻辑, '
        '通过 Vite 构建为小游戏可运行的 JavaScript bundle。软件采用单页面应用架构, 使用 SceneManager 切换'
        '加载页、首页、关卡选择、关卡、经典、排行榜和皮肤等功能界面。'
    )
    for need in [
        '高性能实时渲染: 棋盘包含大量珠子精灵、消除动画和 UI 叠加, 需要稳定帧率',
        '准确触摸输入: 支持点击格子放置珠子、点击道具、弹窗按钮和排行榜区域交互',
        '可靠进度存储: 关卡进度、经典最高分、皮肤选择和道具库存需要本地持久化并可云端同步',
        '可扩展内容配置: 关卡、布局、道具、皮肤和音频路径均采用配置化管理',
        '稳定网络降级: 广告、排行、云同步和数据分析失败时不影响核心玩法继续运行',
    ]:
        pdf.write_bullet(need)

    pdf.write_h2('6.2 总体架构设计')
    pdf.write_body(
        '本软件采用"启动入口 + 引擎核心 + 场景系统 + 管理器模块 + 配置数据 + 服务层"的分层架构。'
        '入口层负责初始化 Canvas、PixiJS、音频、分享、云同步和场景注册; Game 类封装渲染舞台、'
        '逻辑尺寸、Ticker 和开放数据域合成; 业务场景负责具体玩法和界面逻辑。'
    )
    pdf.write_table_auto(
        ['模块层', '模块名称', '功能简述'],
        [
            ['入口层', 'minigame/game.js / src/main.ts', '创建小游戏运行环境, 初始化 Game 并注册场景'],
            ['核心层', 'core/Game.ts', '封装 PixiJS 应用、逻辑尺寸、双 Canvas 合成和 Ticker'],
            ['核心层', 'core/SceneManager.ts', '统一管理场景注册、切换和生命周期'],
            ['场景层', 'scenes/HomeScene.ts', '首页入口、玩法按钮和功能导航'],
            ['场景层', 'scenes/LevelSelectScene.ts', '关卡列表与进度展示'],
            ['场景层', 'scenes/LevelScene.ts', '关卡玩法、计时、道具和通关/失败流程'],
            ['场景层', 'scenes/ClassicScene.ts', '经典无尽玩法与结算'],
            ['场景层', 'scenes/RankScene.ts', '排行榜与开放数据域 overlay'],
            ['场景层', 'scenes/SkinScene.ts', '皮肤选择与预览'],
            ['管理器', 'managers/BoardManager.ts', '棋盘状态、放置、消除和连锁逻辑'],
            ['管理器', 'managers/*.ts', '关卡、道具、皮肤、排行、云同步和用户资料'],
            ['系统层', 'systems/LineDetector.ts', '五连及以上同色连线检测'],
            ['云函数', 'cloudfunctions/caizhu-api', '鉴权、存档、排行榜和用户资料接口'],
        ],
        col_widths=[22, 55, CONTENT_W - 77],
    )

    pdf.write_h2('6.3 模块划分与关系')
    pdf.write_code_block([
        'minigame/game.js',
        '  -> minigame/game-bundle.js',
        '     -> src/main.ts',
        '        -> core/Game.ts',
        '        -> core/SceneManager.ts',
        '        -> managers/CloudSyncManager.ts',
        '        -> scenes/LoadingScene.ts / HomeScene.ts',
        '        -> scenes/LevelSelectScene.ts / LevelScene.ts',
        '        -> scenes/ClassicScene.ts / RankScene.ts / SkinScene.ts',
        '        -> managers/BoardManager.ts / LevelManager.ts / PropManager.ts',
        '        -> gameobjects/BoardView.ts / BallSprite.ts',
        '        -> config/*.ts / ui/*.ts / analytics/index.ts',
    ])
    pdf.write_body(
        '各场景通过 SceneManager 解耦, 进入场景时执行 onEnter, 离开场景时执行 onExit。'
        'BoardManager 作为棋盘逻辑核心被 LevelScene 和 ClassicScene 复用; PersistService、'
        'BackendService 和 CloudSyncManager 提供统一的数据读写与同步能力。'
    )

    pdf.write_h2('6.4 场景系统设计')
    pdf.write_table_auto(
        ['场景', '功能描述', '关键模块'],
        [
            ['loading', '资源加载与健康游戏忠告', 'LoadingScene'],
            ['home', '首页与玩法入口', 'HomeScene'],
            ['levelSelect', '关卡选择', 'LevelSelectScene'],
            ['level', '关卡闯关玩法', 'LevelScene'],
            ['classic', '经典无尽玩法', 'ClassicScene'],
            ['rank', '排行榜', 'RankScene'],
            ['skin', '皮肤选择', 'SkinScene'],
        ],
        col_widths=[32, 58, CONTENT_W - 90],
    )

    # ==================== 七、核心模块详细设计 ====================
    pdf.write_h1('七、核心模块详细设计')
    pdf.write_h2('7.1 游戏入口模块')
    pdf.write_body(
        '游戏入口由 minigame/game.js 与 src/main.ts 协同完成。game.js 作为微信小游戏启动文件, '
        '创建主 Canvas 并加载 Vite 构建后的 game-bundle.js; main.ts 初始化 Game、配置分享、'
        '初始化 analytics、预热 CloudSyncManager、加载分包资源、注册全部场景, 并切换到 LoadingScene 或 HomeScene。'
    )
    pdf.write_code_block([
        'Game.init(canvas)',
        'configureWechatShare()',
        'initAnalytics()',
        'CloudSyncManager.prewarm()',
        'SceneManager.register(loadingScene)',
        'SceneManager.register(homeScene)',
        'SceneManager.switchTo("loading")',
    ])

    pdf.write_h2('7.2 场景管理模块')
    pdf.write_body(
        'SceneManager 维护场景注册表和当前场景引用。切换场景时先调用旧场景 onExit 清理定时器、'
        '原生按钮和临时节点, 再调用新场景 onEnter 挂载界面, 确保同一时间只有一个业务场景响应输入。'
        'Game.ticker 统一驱动帧更新, EventBus 用于棋盘事件在 UI 层和业务层之间解耦。'
    )

    pdf.write_h2('7.3 棋盘与消除模块')
    pdf.write_body(
        'BoardManager 负责维护 9x9 棋盘数组、当前待放置珠子队列、放置合法性校验、'
        'LineDetector 五连检测、消除得分计算、空位填充和连锁判定。BoardView 与 BallSprite 负责'
        '将棋盘状态渲染为 Pixi 精灵, 并播放放置、消除和下落动画。'
    )
    pdf.write_table_auto(
        ['子模块', '功能说明'],
        [
            ['BoardManager', '维护棋盘数组、放置三颗珠子、触发消除和更新得分'],
            ['LineDetector', '扫描横、竖、斜向连续同色珠子, 返回待消除坐标集合'],
            ['PathFinder', '为放置预览和教学引导提供路径辅助计算'],
            ['BoardView', '根据棋盘状态创建/更新 BallSprite 并处理点击映射'],
            ['PreviewPanel', '展示下一批待放置珠子的颜色与顺序'],
        ],
        col_widths=[35, CONTENT_W - 35],
    )
    pdf.write_code_block([
        'placeBalls(points[])',
        '  -> 写入棋盘并扣除预览队列',
        '  -> LineDetector.findLines(board)',
        '  -> 若有连线则消除、加分、下落填充',
        '  -> 递归检测连锁消除',
        '  -> 更新 HUD / ScorePanel 并广播事件',
    ])

    pdf.write_h2('7.4 关卡闯关模式模块')
    pdf.write_body(
        'LevelScene 是关卡玩法核心模块, 负责读取 LevelConfig 和 LevelLayouts、初始化目标分数/时间、'
        '挂载 LevelHud、PropBar、教学引导、特殊棋子介绍、通关与失败弹窗, 并在结束时上报 analytics 事件。'
    )
    show_pic(pdf, '16.jpg')
    show_pic(pdf, '03_level_game.jpg')
    pdf.write_table_auto(
        ['子模块', '功能说明'],
        [
            ['LevelManager', '维护当前关卡号、解锁进度和星级记录'],
            ['LevelHud', '展示关卡号、目标分数、倒计时和进度条'],
            ['PropBar', '展示刷新、撤销、炸弹等道具及库存'],
            ['LevelTutorialOverlay', '首关固定布局教学与手势引导'],
            ['LevelCompleteOverlay', '通关星级、得分和下一关入口'],
            ['LevelFailOverlay', '失败复活、重试和返回操作'],
        ],
        col_widths=[40, CONTENT_W - 40],
    )
    for key in ['04_level_complete.jpg', '05_level_fail.jpg']:
        show_pic(pdf, key)

    pdf.write_h2('7.5 经典无尽模式模块')
    pdf.write_body(
        'ClassicScene 提供分数驱动的无尽挑战。玩家持续放置珠子并通过五连消除累积得分, '
        '棋盘无可放置位置或玩家主动结束时进入 GameOverOverlay。ClassicSaveManager 支持局内续玩, '
        'RankManager 与 LeaderboardManager 负责提交和展示经典模式好友榜成绩。'
    )
    for key in ['13.jpg', '31.jpg']:
        show_pic(pdf, key)

    pdf.write_h2('7.6 道具、皮肤与排行榜模块')
    pdf.write_body(
        'PropManager 管理道具库存和本局消耗; SkinManager 管理当前皮肤与解锁状态; '
        'RankScene 通过 Game.setOpenDataOverlay 将开放数据域 sharedCanvas 合成到主屏, 展示好友排行榜。'
    )
    for key in ['26.jpg', '28.jpg']:
        show_pic(pdf, key)

    pdf.write_h2('7.7 云同步与数据上报模块')
    pdf.write_body(
        'CloudSyncManager 负责启动阶段权威数据拉取、运行中的防抖推送和后台 flush。'
        'BackendService 封装 caizhu-api 的鉴权、存档和排行榜接口; analytics 模块通过'
        '@gp/analytics-sdk 将用户行为事件批量上报到经分系统。SettingsOverlay 提供 BGM/SFX 开关。'
    )
    show_pic(pdf, '30.jpg')

    # ==================== 八、数据结构设计 ====================
    pdf.write_h1('八、数据结构设计')
    pdf.write_h2('8.1 棋盘数据结构')
    pdf.write_code_block([
        'board: (number | null)[][]   // 9x9, 存颜色索引或 null',
        'previewQueue: number[]       // 当前待放置的三颗珠子颜色',
        'score: number                // 当前局得分',
        'comboChain: number           // 连锁消除计数',
    ])
    pdf.write_h2('8.2 关卡配置数据结构')
    pdf.write_code_block([
        'interface LevelDef {',
        '  id: number',
        '  passScore: number',
        '  timeLimit?: number',
        '  starScores: [number, number, number]',
        '  allowedProps: PropType[]',
        '  layoutId?: string',
        '}',
    ])
    pdf.write_h2('8.3 玩家进度数据结构')
    pdf.write_code_block([
        'levelProgress: { currentLevel, starsByLevel }',
        'classicBestScore: number',
        'skinId: string',
        'propInventory: Record<PropType, number>',
        'settings: { bgmOn, sfxOn }',
    ])
    pdf.write_h2('8.4 云端数据结构')
    pdf.write_table_auto(
        ['数据类型', '关键字段', '用途'],
        [
            ['用户存档', 'userId、snapshot、updatedAt', '云端保存关卡与经典进度'],
            ['排行榜记录', 'board、score、profile', '展示经典模式好友榜'],
            ['分析事件', 'event_name、user_id、payload', '统计玩法行为和转化数据'],
        ],
        col_widths=[32, 58, CONTENT_W - 90],
    )

    # ==================== 九、数据接口设计 ====================
    pdf.write_h1('九、数据接口设计')
    pdf.write_h2('9.1 本地存储接口')
    pdf.write_body(
        '本地存储由 PlatformService 和 PersistService 统一封装, 业务模块使用同步读写接口保存进度、'
        '设置、经典最高分、皮肤选择和道具库存。存储失败时使用默认值兜底, 不阻塞游戏流程。'
    )
    pdf.write_h2('9.2 云服务接口')
    pdf.write_table_auto(
        ['接口', '功能说明'],
        [
            ['/auth/login', '获取用户身份令牌并绑定平台用户标识'],
            ['/save/pull', '拉取云端权威存档'],
            ['/save/push', '推送本地最新存档快照'],
            ['/leaderboard/submit', '提交经典模式排行榜成绩'],
            ['/leaderboard/list', '获取排行榜列表'],
            ['analytics-ingest', '接收客户端批量行为事件'],
        ],
        col_widths=[42, CONTENT_W - 42],
    )
    pdf.write_h2('9.3 微信平台接口')
    pdf.write_body(
        '本软件使用微信小游戏 Canvas、分包加载、激励视频广告、分享、开放数据域、游戏圈按钮和隐私授权等能力。'
        '所有平台调用均通过 PlatformService 和工具层封装, 并在不可用或失败时静默降级。'
    )

    # ==================== 十、出错处理设计 ====================
    pdf.write_h1('十、出错处理设计')
    pdf.write_h2('10.1 网络异常处理')
    for item in [
        '云同步失败时保留本地存档, 并在下次启动或后台 flush 时重试',
        '排行榜拉取失败时显示空状态或缓存数据, 不影响核心玩法',
        '广告不可用时根据业务场景提示稍后重试或走不可用降级逻辑',
        'analytics 上报失败时本地丢弃或下次批量重试, 不阻塞游戏',
    ]:
        pdf.write_bullet(item)
    pdf.write_h2('10.2 数据异常处理')
    for item in [
        '配置缺失时使用默认值兜底, 防止关卡初始化中断',
        '存档 JSON 解析失败时返回默认结构, 避免坏档导致白屏',
        '无效颜色索引或纹理缺失时跳过绘制, 并在控制台记录警告',
        '排行榜用户资料缺失时使用默认头像昵称展示',
    ]:
        pdf.write_bullet(item)
    pdf.write_h2('10.3 运行时异常处理')
    for item in [
        'GameGlobal.onError / onUnhandledRejection 捕获全局异常并上报 analytics',
        '场景退出时清理 ticker 回调、原生按钮和临时容器, 避免跨场景残留',
        '输入处理在动画、弹窗或教学锁定期间提前返回, 避免重复触发',
        '资源加载失败时使用程序绘制兜底 UI, 确保主要功能可用',
    ]:
        pdf.write_bullet(item)

    # ==================== 十一、性能优化设计 ====================
    pdf.write_h1('十一、性能优化设计')
    pdf.write_h2('11.1 资源管理优化')
    for item in [
        '通过微信分包 subpkg_assets 拆分首页、关卡、皮肤和音频资源, 降低首包体积',
        'assetPreloader 与 imageTexture 统一纹理加载与缓存, 避免重复创建 Texture',
        'orbLoader 与 iconLoader 按需预加载珠子与道具图标',
        '场景退出时销毁动态创建的 Pixi 容器和文本节点, 减少内存泄漏',
    ]:
        pdf.write_bullet(item)
    pdf.write_h2('11.2 渲染性能优化')
    for item in [
        '使用 PixiJS 承担精灵批处理、纹理管理和 WebGL 舞台渲染',
        'Game 采用双 Canvas 合成方案, 将开放数据域 sharedCanvas 与 Pixi 离屏渲染结果合成上屏',
        'BallSprite 支持纹理模式与程序绘制模式切换, 兼顾包体与视觉效果',
        'TweenManager 统一管理补间动画, 完成后及时移除回调',
    ]:
        pdf.write_bullet(item)
    pdf.write_h2('11.3 加载与包体优化')
    for item in [
        'Vite 构建输出单一小游戏 bundle, 便于微信小游戏加载',
        'LoadingScene 展示健康游戏忠告和加载进度, 避免白屏等待',
        'main.ts 并行加载分包、珠子纹理和关键 UI 资源后再进入首页',
        'AudioManager 按需创建 InnerAudioContext, 避免音频上下文数量超限',
    ]:
        pdf.write_bullet(item)


def write_pic_requirements():
    PICS_DIR.mkdir(parents=True, exist_ok=True)
    target = PICS_DIR / '截图清单.txt'
    lines = [
        '彩珠五连软著截图清单',
        '',
        '请按以下文件名放入 JPG/PNG 截图。推荐使用竖屏手机截图，尽量保留完整小游戏画面。',
        '脚本优先读取对应文件名；当前 PDF 中已生成占位框，补图后重新运行 generate_softcopyright_doc_pdf.py 即可替换。',
        '',
    ]
    for filename, caption, requirement in PIC_SPECS:
        lines.append(f'{filename} - {caption}')
        lines.append(f'  {requirement}')
        lines.append('')
    target.write_text('\n'.join(lines).rstrip() + '\n', encoding='utf-8')


def main():
    write_pic_requirements()
    pdf = DocPDF()
    pdf.add_font('Songti', '', SONGTI_PATH)
    write_document(pdf)
    pdf.output(str(OUTPUT))

    from pypdf import PdfReader
    reader = PdfReader(str(OUTPUT))
    total = len(reader.pages)

    print('=' * 50)
    print('  软著文档鉴别材料(设计说明书) PDF 生成报告')
    print('=' * 50)
    print(f'  软件名称:     {SOFTWARE_FULL_NAME} {SOFTWARE_VERSION}')
    print(f'  申请人:       {APPLICANT_NAME}')
    print(f'  文档类型:     设计说明书')
    print(f'  生成页数:     {total} 页')
    print(f'  输出文件:     {OUTPUT}')
    print(f'  截图目录:     {PICS_DIR}')
    print('=' * 50)
    if total <= 60:
        print('  文档不足60页，全部提交即可')
    else:
        print('  文档超过60页，需要提交前30页+后30页')
    print('  文档生成完毕')


if __name__ == '__main__':
    main()
