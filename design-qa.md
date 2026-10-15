# 内容工作台 · 视觉与交互 QA

final result: passed

## Desktop material folders · 2026-10-13

- Source visual: `artifacts/material-folder-reference-20261013.png` (user supplied desktop folder reference).
- Implementation: `artifacts/material-desktop-folders-20261013.png`, desktop browser viewport 1365 × 900; mobile evidence: `artifacts/material-desktop-folders-mobile-20261013.png`, viewport 390 × 844. Temporary viewport overrides were reset after checking.
- Image dimensions: reference 1042 × 698 px, desktop capture 1350 × 890 px, phone capture 375 × 812 px. The capture API omits scrollbar space; comparisons use proportional display scaling, with no density-dependent pixel equality assumed.
- Same-input visual comparison: `artifacts/material-folders-comparison-20261013.png`, rendered from `artifacts/material-folders-comparison-20261013.html`. Source and implementation are displayed together, scaled proportionally rather than treated as pixel-identical screens. The reference is an operating-system icon grid; the implementation retains the existing app navigation, uploads and filters.
- Focused region: folder silhouettes, image/document emblems, centered names and project counts were inspected in the comparison and the full-size desktop screenshot. Green instead of blue and the three product categories are intentional adaptations.

### Findings and iteration

- The first category-card approach did not satisfy the user's explicit desktop-file-manager direction. It was replaced with independent folder icons and a folder/content navigation flow, without category-card surfaces. This report assesses the revised screenshot evidence.
- Typography: readable centered labels and subdued counts, with existing app font fallbacks. Image names remain in details; only topics appear below thumbnails.
- Spacing/layout: independent icons on a regular grid; desktop pictures use 220 px tall previews, phone pictures 158 px. Documents appear in their own icon grid. At 390 px, the document width stays within the viewport (375 px available content) and both image columns fit.
- Color: the existing green palette is retained; selection and keyboard focus remain visible. Motion is small and disabled with reduced-motion preference.
- Assets: a transparent generated folder raster supplies the layered silhouette; existing Phosphor emblems identify pictures, documents and terminology. Image cards retain their original files and cropping behavior. Some existing local development materials are synthetic visual test patterns; this change does not alter those stored files.
- Copy/content: folder labels, quantities and type headings identify the actual materials. Root search shows matching pictures and documents in separate sections, maintaining relevance order within each type.
- Browser checks: open image/document folders, open a document's details, return to the folder root, search the topic alias `125`, and inspect the phone folder and image layouts. Browser error log was empty. Upload compatibility across real devices was not retested for this visual change.
- Validation: production build completed; all 115 automated tests passed, including Sites compatibility and material grouping behavior. No remaining actionable P0/P1/P2 findings in the scoped folder adaptation.

final result: passed

## 比较目标

- 源视觉：`C:/Users/20103/.codex/generated_images/01a08114-a5b6-7163-8c9d-54a3a67eafd7/exec-e801e6a8-88b8-4c1e-9526-00e80ffb4b47.png`
- 实现截图：`artifacts/desktop-final.png`
- 状态：默认示例工作空间，创作页、示例陶瓷杯文章，无弹窗；真实服务未配置。
- 源图 1488×1058；实现 1488×1058；CSS viewport 1488×1058，deviceScaleFactor=1。无需密度缩放；合并比较画布 2976×1058。
- 全屏同输入比较：`artifacts/comparison-final.png`。文章区域同输入比较：`artifacts/comparison-article.png`，每侧 687×515；正文、标题与间距可清晰检查。
- 初轮浏览器：独立 profile 的本地 Headless Edge，经 CDP 捕获；当时没有可调用的应用内 Browser 控制工具，没有使用用户日常浏览器 profile 或个人标签页。2026-09-09 恢复验证时，已改用新提供的应用内浏览器控制工具。

## 比较历史与已修复问题

1. 初始组合证据 `artifacts/comparison-initial.png`：P2 主标题与正文偏小，聊天气泡内边距偏大，导致助手回复较参考下移。修复：桌面标题 32px、正文 18px；气泡内边距 12px、行距 1.65；素材附件缩短；对话左边距调整为 30px。
2. 修复后重新捕获 `artifacts/desktop-final.png` 并生成上述全屏与局部比较。主要版式、封面比例、双栏结构、固定输入区、预览底栏与字体层级已符合目标，没有未解决的 P0/P1/P2 视觉问题。

## 必查表面

- 字体：Noto Sans SC / Microsoft YaHei。桌面标题 32px，正文 18px，适配较小窗口后合理缩小；无标题截断。字形与源图的精确字体不能完全一致，属 P3。
- 布局：左导航 205px，顶栏 68px，创作/预览约 42.25:57.75；封面实际框 x775,y132,w685,h285，与参考位置和 2.4:1 比例匹配。输入与同步操作固定可达。
- 颜色：森林绿 #376747，浅绿 #eaf1eb，暖灰背景 #f8f9f6，琥珀风险区与细线分隔；没有增加大块装饰背景。
- 图像：生成独立 1942×809 的陶瓷杯/窗边/秋日阳光实拍风资产；已放入项目 public/assets/autumn-cup.png。照片构图与源图接近，非完全同一照片；细节差异为 P3。图标使用 Phosphor，未手绘替代图像。
- 文案：标题、摘要、核心标签保留。示例正文改为不含虚构产品质量依据的演示文案；实际服务未配置，因此按钮、保存目的地与提示体现真实运行状态。这是有意的功能约束，不应改回伪造已连接状态。

## 响应式与交互

- 390×844 CSS viewport，deviceScaleFactor=1；`artifacts/mobile-compose.png`、`artifacts/mobile-preview.png`，合并证据 `artifacts/mobile-pair.png`。窄屏改为创作/预览标签切换，输入框与底部主操作可见，无水平溢出。长内容在独立区域滚动。
- `artifacts/browser-results.json` 记录 15 项通过的真实浏览器检查：风险弹窗、引用不随下一次素材选择变化、文件上传、素材说明编辑、生成/本地持久保存、HTML 下载、草稿重开、新建文章清空、节气与服务状态、邮件未配置反馈、移动端控件、私有数据库访问拒绝、账号切换后的旧响应隔离、运行时异常检查。
- 2026-09-09：18 项自动测试与生产构建通过；在应用内浏览器重新验证创作需求提交、演示生成和草稿记录。生成结果明确显示“已保存本地，尚未同步微信”。
- 整个主流程 Runtime.exceptionThrown=0。预期的未配置邮件响应和私有数据请求拒绝是测试覆盖的错误状态，不属于页面脚本异常。
- 按钮有悬停与键盘焦点；输入有标签；弹窗支持 Escape 和焦点循环；图片有 alt；支持 reduced motion。

## 剩余边界

- 邮件、真实模型、搜索和微信没有配置凭据，无法在本轮验证真实外部服务结果。
- 视觉 QA 通过表示本地界面与已选目标的实现可交付，不表示外部客户生产部署或法律审查已通过。
- P3：源图与实际字体、摄影细节、部分帮助文案的断行存在细微差异；不影响核心流程。

## Login UI · 2026-10-13

**Source visual truth:** `C:/Users/ty/AppData/Local/Temp/codex-clipboard-2f25e533-0e9d-4e9e-b6d7-3884ed6b1c1d.png` (user-supplied shadcn login reference, 3056 × 1656).

**Implementation capture:** `artifacts/login-ui-after-desktop.jpg` (871 × 764; browser viewport 871 × 764 CSS px, DPR 2; email tab with SMTP unavailable in the isolated preview).

**Comparison evidence:** `artifacts/login-ui-design-comparison.jpg`. The comparison crops the reference card and the implementation card, then normalizes both crops to 640 px tall. The reference uses password and social login controls that do not exist in this product; the implementation intentionally uses the existing email OTP flow.

**Focused region comparison:** Header, email-login identifier, form controls, primary action, feedback state, and card boundary were readable in the normalized card comparison. A separate 390 × 844 browser pass confirmed the email-code action stacks cleanly, keeps the dialog inside the viewport, and has no horizontal overflow.

**Findings**

- No actionable P0, P1, or P2 visual mismatches. The centered white card, muted surrounding context, single-column field rhythm, rounded controls, and restrained elevation follow the selected shadcn reference. The green brand mark and email OTP fields are intentional product adaptations.

**Implementation checklist**

- [x] Keep the existing email OTP submission, resend cooldown, validation, success, and error paths.
- [x] Scope all new visual rules to the auth modal and include narrow-phone layout plus reduced-motion support.
- [x] Verify the email login view in the browser and run the full automated suite.

**Follow-up polish**

- 邮箱 SMTP 未配置时，登录卡会明确提示服务暂不可用，不伪造验证码已发送状态。

final result: passed
