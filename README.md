# Desktopet 1.2.2

Windows 桌面陪伴，支持 DeepSeek 与 Gemini 两个角色，界面随角色切换配色。

## 使用

安装 `Desktopet-1.2.2-Setup.exe`，右键人物打开设置，填写当前角色的 API Key 和对话保存目录。

- 单击人物立即开关聊天，保留柔和过渡；拖拽移动，标题栏切换两个原版角色，各自保留配置和聊天上下文。
- 支持联网问答、时间与天气查询；思考中显示计时，回答不设额外字数限制。
- 麦克风按钮调用 Windows 语音输入，转成文字后自行确认发送；需要联网和可用麦克风，首次使用按系统提示完成设置。
- 回答下方可重新生成或复制。重新生成从所选回答继续，后续聊天从此处重启，已保存的记录不删除。
- 新拟物界面，支持分项透明度、始终置顶和开机启动。
- 问答按日期追加到所选目录的 `对话积累.md`；两个角色的密钥分别使用 Windows 加密保存。

升级保留设置、密钥、记录和已有启动入口，不额外创建桌面快捷方式。当前版本暂时关闭 Q 版切换和人物旁问候气泡。

## 1.2.2 优化

- 修复聊天时透明窗口被误判为整屏遮挡，导致其他应用动画、视频暂停的问题。
- 去除单击后的等待，聊天框立即响应，保留 180 毫秒自然过渡和原有笑脸效果。

## 本地运行

```powershell
npm ci
npm start
npm test
npm run dist -- --publish never
npm run verify:package
```

源码不包含个人密钥、设置和对话记录。语音识别由 [Windows 语音输入](https://support.microsoft.com/en-us/accessibility/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc) 提供。

角色素材与出处：[DeepSeek](assets/character-chibi.md)、[Gemini](assets/gemini.md)。
