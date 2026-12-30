# VoiceToAR

微信原生小程序原型。用手机扫描赤狐图片，通过 XR-Frame 将三维狐狸绑定到图面。当前版本使用固定识别图和本地 GLB，尚未接入语音识别或 AI 生成。真机追踪效果待验证。

## 本地运行

1. 将 `project.config.example.json` 复制为 `project.config.json`，用自己的小程序 AppID 替换 `YOUR_WECHAT_APPID`。
2. 在微信开发者工具中导入仓库根目录，编译后选择「预览」，用有开发权限的微信账号扫码。
3. 在另一块屏幕上打开[赤狐识别原图](assets/markers/test-marker.jpg)，或将其打印出来。
4. 在手机上点「开始扫描」，允许使用摄像头并对准完整图片。移动手机观察模型，移动图片检查跟随效果。

首页使用 Skyline。AR 页面使用 WebView 承载独立的 XR-Frame 组件。相机画面仅用于本地预览和追踪。

## 测试资源与署名

- [赤狐照片](https://unsplash.com/photos/a-red-fox-standing-on-top-of-a-forest-floor-0bv_FQIdu0w)由 David Gomez 拍摄，按 [Unsplash License](https://unsplash.com/license) 使用，裁切并缩放至 1080 × 1080。
- [Fox 模型](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox)来自 Khronos glTF Sample Assets。原始模型由 PixelMannen 制作（2014，[CC0](https://creativecommons.org/publicdomain/zero/1.0/)），绑定与动画由 tomkranis 制作（2014），glTF 转换由 @AsoboStudio 和 @scurest 完成（2017）。绑定、动画与转换按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。仓库中的 GLB 仅更改了文件名。
