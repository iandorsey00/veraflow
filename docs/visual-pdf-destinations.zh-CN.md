# 可视化 PDF 目标

[English](visual-pdf-destinations.md)

打开**工作流 → 目标配置向导 → 可视化 PDF**，即可在不可填写的 PDF 或扫描件上放置字段。请选择空白核流表单或已注册的工作流修订版，再上传 PDF。使用**上一页**和**下一页**在本地预览各页。向导无需 OCR。

选择原生字段后，在页面上拖动鼠标绘制矩形。拖动矩形可移动，拖动角点可调整大小。也可通过**添加放置区域**创建矩形。选中列表中的放置区域可调整字段和类型、在**位置和大小**中输入精确百分比，或移除该区域。

- **文本**使用单行。**多行文本**保留换行，也可自动折行。可以选择字号与水平对齐方式。如果文字放不下，**报告溢出**会停止生成。**缩小字号**最小可缩至 6 磅，仍放不下时会报告溢出。
- **对勾**在布尔字段或选择字段匹配指定原生值时绘制矢量标记。可用同一字段放置两处标记，分别对应不同选项。未匹配的标记保持空白。
- **预览已填写的 PDF**使用与正式生成相同的绘制逻辑。可以选择本地 JSON 或 JSON5 记录来预览确切的样例值，也可使用内置虚构值。样例数据仅用于预览，不代表已核验或授权。工作流转换作用于实际实例，因此请直接提供希望看到的预览值。

复核、导出并注册放置配置。若要重新打开，请在可视化 PDF 中选择注册的工作流修订版，然后选择**打开已固定的目标**。若要迁移到其他后台进程状态目录，请上传完全相同的 PDF 和可选字体，再选择**高级 → 导入 PDF 目标设置**。

## 放置与输出约定

可视化目标使用 `veraflow-pdf-destination` 版本 2。每处放置引用一个原生字段以及从 1 开始的页码。矩形相对可见页面采用 0 至 10,000 的整数坐标，原点为显示页面的左上角。可见区域是 CropBox 与 MediaBox 的交集；两者不相交时使用 MediaBox。坐标遵循页面所显示的直角旋转。区域重叠时，按配置顺序绘制。目标指纹包含模板内容、放置设置及可选的外观字体。修改后须使用新修订版并重新授权。

生成时以新增页面内容的方式保留原来的图像与矢量内容流。后台进程保留完整的模板副本，以原子方式生成单独的输出，重试时不会覆盖现有结果。结构读回会重新打开生成的文件，检查新增内容流是否在预期页。结构检查无法确认实际显示效果。请用 PDF 阅读器检查放置位置、可见性与可读性，然后完成实例。

[可填写 PDF 目标](pdf-destinations.zh-CN.md)的文件限制、字体配置和恢复行为也适用于此处。仅预览使用用户的浏览器，后台生成无需浏览器或 OCR。复杂文字排版和少见的 PDF 图像或字体编码可能因阅读器而异。请选择覆盖所需文字的字体，并检查填写后的预览。对于带 AcroForm 字段的 PDF，请选择**可填写 PDF**。

## 虚构 PDF 示例

请使用新的状态目录。在 macOS 上从核流源码目录运行：

```sh
npm ci
vf_state=$(mktemp -d)
./scripts/veraflow workflow-worker --state "$vf_state" --dashboard-port 0
```

打开终端中显示的控制面板链接。在 Windows 中，可以用 `node scripts/veraflow` 启动后台进程，并给 `--state` 指定新的临时目录。

1. **配置并注册。** 选择**可视化 PDF**，加载 [shipping.vf](../examples/source/visual-pdf/shipping.vf) 和 [shipping.pdf](../examples/source/visual-pdf/shipping.pdf)。在第 1 页的 Applicant、Reference、Notes 和 Include return envelope 框内绘制区域。将 Notes 设为多行，回邮信封标记设为 `true`。第 2 页将两处对勾绑定到 Routing，分别对应 Priority 和 Standard，再添加 Routing note 区域。将 [shipping.source.json](../examples/source/visual-pdf/shipping.source.json) 作为样例，预览两页。返回放置区域，复核、导出并注册。需要核对精确位置时，可以导入随附的[放置设置](../examples/source/visual-pdf/shipping.pdf-destination.json)。
2. **核验、授权并生成。** 从已注册定义选择**创建实例**，加载 `shipping.source.json`，使用 `Zoë Chen` 独立核验 Applicant。授权该可视化目标指纹，然后加入自动填写队列。预期结果为**读回六处、零项不符、跳过一处标记**。
3. **检查输出。** 下载生成的 PDF。第 1 页应显示 `Zoë Chen`、`+001.250e2`、两行备注及信封对勾。第 2 页应保持横向，Priority 框有对勾，并显示 `Return label enclosed`，Standard 框保持空白。重新打开原始 `shipping.pdf` 并确认原来的填写框仍为空白。

专项回归命令：

```sh
node --import tsx --test tests/visual-pdf.test.ts tests/pdf-destination.test.ts && npm run test:ui -- --workers=2 visual-pdf pdf-destination
```
