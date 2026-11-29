## Desktop and CLI 0.32.0

The **Destination builder** can now populate local PDFs from verified records. **Fillable PDF** discovers and maps AcroForm controls. **Visual PDF** places text and conditional checkmarks on non-fillable and scanned pages, with local sample previews and support for cropped and rotated pages. [Fillable PDF](https://github.com/iandorsey00/veraflow/blob/main/docs/pdf-destinations.md) · [Visual PDF](https://github.com/iandorsey00/veraflow/blob/main/docs/visual-pdf-destinations.md)

The worker requires a separately running source checkout with Node.js 24. Local PDF previews use PDF.js from that checkout, and PDF generation needs no Chromium. Structural readback checks saved field values or the added page streams. Always review appearance in a PDF reader. Signed, encrypted, XFA and active-content PDFs are unsupported. Web stays at 0.6.1 and Integrations at 0.2.0.

macOS packages use ad hoc signatures without Developer ID or notarization. The Windows installer has no publisher signature. Compare downloads with `SHA256SUMS.txt`. Updater artifacts carry the established VeraFlow update signatures.

## 桌面版和命令行 0.32.0

**目标配置向导**现在可使用已核验记录填写本地 PDF。**可填写 PDF**会识别并映射 AcroForm 控件。**可视化 PDF**可以在不可填写的 PDF 或扫描件上放置文字与条件对勾，支持本地样例预览以及裁剪或旋转的页面。[可填写 PDF](https://github.com/iandorsey00/veraflow/blob/main/docs/pdf-destinations.zh-CN.md) · [可视化 PDF](https://github.com/iandorsey00/veraflow/blob/main/docs/visual-pdf-destinations.zh-CN.md)

后台进程需使用 Node.js 24 从源码目录单独运行。本地预览使用该目录中的 PDF.js，生成 PDF 无需 Chromium。结构读回核对已保存的字段值或新加入的页面内容流，请在 PDF 阅读器中复核实际效果。不支持已签名、加密、XFA 或含活动内容的 PDF。网页版保持 0.6.1，Integrations 保持 0.2.0。

macOS 安装包采用临时签名，尚无 Developer ID 签名或公证。Windows 安装包无发布者签名。请使用 `SHA256SUMS.txt` 核对下载文件。更新包继续使用核流现有的更新签名。
