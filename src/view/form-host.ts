/**
 * **表单图层宿主**：一块居中浮在绘图区上的画布。
 *
 * 单独一个文件是为了按需加载：它带着 `ice-web-components-dsl` 与表单用到的控件，
 * 只有第一次 `collect_input`（人机回环中断）时才下载 / 解析 —— `StageView` 用动态 import
 * 加载本模块（webpack 异步 chunk `form-layer`）。
 */
import { FormLayer } from './form-layer';
import { layerEl, type LayerHost } from './layer-host';
import type { StageOptions } from './stage';

/** 表单的宿主：一块居中浮在绘图区上的画布。 */
export class FormHost implements LayerHost {
  readonly kind = 'form' as const;
  readonly el: HTMLElement;
  /** 表单层的层根是整屏透明的，**卡片是里面那块 `.stage-form`**。 */
  readonly cardEl: HTMLElement;
  readonly diagnostics: string | null;

  private readonly wrap: HTMLElement;
  private readonly layer: FormLayer;
  private readonly cssWidth: number;

  constructor(dsl: any, cssWidth: number, toolCallId: string, options: StageOptions) {
    this.cssWidth = cssWidth;
    this.el = layerEl('form');
    this.wrap = document.createElement('div');
    this.wrap.className = 'stage-form';
    this.cardEl = this.wrap;

    let diagnostics: string | null = null;
    this.layer = new FormLayer(dsl, this.__available(), {
      onDiagnostics: (text) => {
        diagnostics = text;
      },
      onSubmit: (values) => options.onFormSubmit?.(values, toolCallId),
    });
    this.diagnostics = diagnostics;

    this.wrap.append(this.layer.canvas);
    this.el.append(this.wrap);
    // 构造时还没进 DOM，`__available()` 拿到的多半是兜底值；`show()` 里那次 fit 会纠正。
    this.fit(cssWidth, 0);
  }

  fit(width: number, height: number): void {
    const w = this.__available() || width || this.cssWidth;
    if (w > 0) this.layer.fit(w);
  }

  submitPoint(): { x: number; y: number } | null {
    const rect = this.layer.submitRect();
    if (!rect) return null;
    // canvas 里没有 DOM 目标可点击，只能按引擎给的绝对原点 + 画布在页面里的位置算
    const box = this.layer.canvas.getBoundingClientRect();
    return { x: box.left + rect.left + rect.width / 2, y: box.top + rect.top + rect.height / 2 };
  }

  values(): Record<string, any> {
    return this.layer.values();
  }

  setValues(values: Record<string, any>): void {
    this.layer.setValues(values);
  }

  fieldTexts(): Array<{ name: string; text: string | null }> {
    return this.layer.fieldTexts();
  }

  markSubmitted(): void {
    this.layer.markSubmitted();
  }

  destroy(): void {
    this.layer.destroy();
  }

  /**
   * 表单能给多宽。
   *
   * ⚠️ 必须量**内容盒**，不能用 `clientWidth`：`clientWidth` **包含内边距**，
   * 而画布是 `display:block` 排在内容盒里的。用 `clientWidth` 的话
   * `fitCanvasToDisplaySize` 会把画布显式设成"比内容盒宽 `padding*2`"，
   * 直接溢出面板（表现是右边一截压在边框外面）。
   *
   * 量不到（构造时还没进 DOM）时退回一个保守值 ——
   * 反正 `fit()` 在 `show()` 里会立刻用真实宽度纠正一次。
   */
  private __available(): number {
    const wrap = this.wrap;
    const style = wrap.ownerDocument.defaultView?.getComputedStyle(wrap);
    const padL = parseFloat(style?.paddingLeft ?? '0') || 0;
    const padR = parseFloat(style?.paddingRight ?? '0') || 0;
    const inner = wrap.clientWidth - padL - padR;
    if (inner > 0) return inner;
    return Math.min(720, Math.max(320, this.cssWidth - 64));
  }
}
