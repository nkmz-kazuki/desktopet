# Gemini 角色素材

角色设计：ZipZipPipe。这里是非官方角色形象，与 Google 官方产品形象无关。

- 原版立绘：[作者《AI娘化》图 5](https://www.pixiv.net/artworks/148186519)。使用与用户附件一致的 3072×5504 原始 JPEG，SHA-256：`1353cf80c62b1841f0b59671a693aef945a297c586c9ad32f1a36efc5e3e15ab`。[原始文件档案](https://github.com/shuaizenge/ai-girls/blob/main/characters/gemini/adult/zipzippipe-pixiv-148186519-p04.jpg)。
- Q 版参考：[ZipZipPipe《大AI和小AI们》](https://www.bilibili.com/video/BV1tE9XBbErS/)，11 秒处。[完整截帧档案](https://github.com/shuaizenge/ai-girls/blob/main/characters/gemini/chibi/zipzippipe-BV1tE9XBbErS-11s.png)，SHA-256：`d496c4edf07b964e18cce99b007c913237c9d44d1c8088fb84ea83e1972d1364`。
- 作者在[《“亿万”身家的她们》](https://www.bilibili.com/video/BV1bARXBYEZz/)简介中欢迎分享与再创作；其中 CC BY-NC-SA 段落指向 DeepSeek 的特定设计，不能用作 Gemini 的通用标准许可。这里保留作者署名和出处，商业或进一步分发需另核对原作者条款。

## 项目文件

`gemini.png`、`gemini-happy.png`、`gemini-chibi.png`、`gemini-chibi-happy.png` 均为 1024×1536 的透明 PNG，由内置 imagegen 根据上述参考制作。睁眼/眯眼笑两帧共用画布和显示位置，不施加单独位移。应用中保留睁眼帧的身体，只在眼部覆盖羽化的笑脸区域，避免生成图的细微差异使头发、衣服或身体闪动。`gemini-avatar.png` 是原版透明图的人物头部裁切，用于聊天头像和系统托盘；软件图标保持原样。

## 使用的生成提示

两张睁眼帧分别使用原版 JPEG 和 Q 版截帧作为唯一编辑目标，内置工具开启透明背景：

> Use case: background-extraction. Prepare a transparent desktop sprite from this exact Gemini catgirl illustration. Remove only the white/off-white background, including gaps. Preserve the open magenta/gold eyes, mouth, pose, hair, cat ears, tail, costume, hands, shoes, floating stars, colors and proportions. Full character on a centered 1024x1536 transparent canvas with about 24px below the soles. No cropping, stretching, redesign, backdrop, ground, shadow, text or watermark.

两张笑脸帧分别以上一步同形态睁眼 PNG 为唯一编辑目标，内置工具保留透明背景：

> Use case: precise-object-edit. Change only the two eyes into happily closed smiling eyes, with curved anime eyelids and lashes. Keep mouth and every other detail unchanged, including face outline, hair, ears, ornaments, floating stars, hands, body, clothes, tail, shoes and alpha. Exactly the same 1024x1536 canvas, position, scale and silhouette; no crop, shift, zoom, redesign, glow, shadow, background, text or watermark.

后续眼部微调仍用内置 imagegen，以各自笑脸帧为编辑目标：

> Refine only the two closed smiling eye shapes: about 25% shorter in width, about 50% thinner strokes, and visibly lighter muted mauve-brown around #967786. Keep subtle curved eyelids with one or two delicate outer lashes. Preserve eye centers and head tilt; both eyes fully closed. Keep eyebrows, mouth, cheeks, nose, all other details, exact 1024x1536 canvas, registration and transparent alpha unchanged.

当前采用的颜色调整：保留上述已确认的小眼线尺寸，用内置 imagegen 将两帧眼线改回黑色：

> Color change only: recolor the existing two closed-eye eyelid/eyelash strokes to near-black #17111b. Preserve the current approved small stroke silhouette, width, height, thickness, curvature, lash lengths, eye centers and head tilt. Both eyes remain closed. No enlargement, thickening, reshaping or other edits. Keep the full 1024x1536 canvas, registration and transparent alpha unchanged.
