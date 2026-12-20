/**
 * **图表图层宿主**：两块画布（图表 + 控件条），两个 ICE 实例。
 *
 * 单独一个文件是因为它带着最重的两个运行时依赖（`ice-chart` 391KB + `ice-chart-dsl`）——
 * `StageView` 用**动态 import** 加载这个模块（webpack 异步 chunk `chart-layer`），
 * 首屏只画工艺图时不下载、不解析。
 *
 * 为什么控件条不在图表那张画布上直接画：`ice-chart` 内部自己 `new ICE()`，不接受外部实例；
 * 硬塞只能走 `addMark`，而那是**按数据坐标**摆位的槽位（适合"锚在异常点上的浮动按钮"），
 * 不适合"绘图区底部一条控件栏"。两种需求，两个层。
 *
 * 控件条挂在宿主**底部**（CSS `position:absolute; bottom:…`），也就是"浮在绘图区底部"。
 */
import { ChartAdapter } from './chart-adapter';
import { WidgetLayer } from './widget-layer';
import { layerEl, type LayerHost } from './layer-host';
import type { StageOptions } from './stage';

/** 控件条高度（CSS 像素）。与 `.stage-widget` 的 CSS 写的是同一个数，改一处要改两处。 */
const WIDGET_BAR_HEIGHT = 56;

export class ChartHost implements LayerHost {
  readonly kind = 'chart' as const;
  readonly el: HTMLElement;
  /** 图表层的层根**就是**那张卡片（CSS 给的背景 / 圆角 / 阴影）。 */
  readonly cardEl: HTMLElement;

  private readonly chartWrap: HTMLElement;
  private readonly widgetWrap: HTMLElement;
  private readonly adapter: ChartAdapter;
  private readonly widgetLayer: WidgetLayer | null;
  /** 图真画出来了才把控件条亮出来（校验没过的图表不该白占第二块画布）。 */
  private widgetShown = false;
  private cssWidth = 0;
  private cssHeight = 0;

  constructor(
    options: StageOptions,
    cssWidth: number,
    cssHeight: number,
    private readonly toolCallId: () => string
  ) {
    this.el = layerEl('chart');
    this.cardEl = this.el;

    this.chartWrap = document.createElement('div');
    this.chartWrap.className = 'stage-chart';
    const chartCanvas = document.createElement('canvas');
    this.chartWrap.append(chartCanvas);
    // 图表的实例是 `createChart` 自己建的（上游缺口第 7 条），所以 `ChartAdapter` 里
    // 拿不到外部实例 —— 这是三个图层里唯一不能共用引擎的一个。
    this.adapter = new ChartAdapter(chartCanvas, options.handlers ?? {});

    this.widgetWrap = document.createElement('div');
    this.widgetWrap.className = 'stage-widget';
    this.widgetWrap.hidden = true;
    if (options.widgets) {
      const widgets = options.widgets;
      this.widgetLayer = new WidgetLayer(widgets.actions, {
        height: WIDGET_BAR_HEIGHT,
        onAction: (actionId) => widgets.onAction(actionId, this.toolCallId()),
      });
      this.widgetWrap.append(this.widgetLayer.canvas);
    } else {
      this.widgetLayer = null;
    }

    this.el.append(this.chartWrap, this.widgetWrap);
    this.fit(cssWidth, cssHeight);
  }

  /** 挂一份图表 DSL。校验没过时**不提交**（`ChartAdapter.mount` 在 `setOption` 之前就返回了）。 */
  mount(dsl: any): { ok: boolean; diagnostics: string | null } {
    const result = this.adapter.mount(dsl);
    if (!result.ok) return result;
    if (this.widgetLayer && !this.widgetShown) {
      this.widgetShown = true;
      this.widgetWrap.hidden = false;
    }
    this.fit(this.cssWidth, this.cssHeight);
    return result;
  }

  appendRows(rows: any[][]): boolean {
    return this.adapter.appendRows(rows);
  }

  pointAt(value: any): boolean {
    return this.adapter.pointAt(value);
  }

  clearPoint(): void {
    this.adapter.clearPoint();
  }

  widgetRects(): Array<{ id: string; top: number; left: number; width: number; height: number }> {
    return this.widgetLayer?.buttonRects() ?? [];
  }

  fit(width: number, height: number): void {
    if (width > 0 && height > 0) {
      this.cssWidth = width;
      this.cssHeight = height;
    }
    // 尺寸一律**问容器**，不在 JS 里重算一遍 CSS 的盒子 —— 那等于把布局抄一份，
    // 改一次 CSS 就得改一次 JS（控件条高度、间距、内边距全在里面）。
    const chartW = this.chartWrap.clientWidth;
    const chartH = this.chartWrap.clientHeight;
    if (chartW > 0 && chartH > 0) this.adapter.resize(chartW, chartH);
    if (this.widgetLayer) {
      const w = this.widgetWrap.clientWidth || this.cssWidth;
      if (w > 0) this.widgetLayer.fit(w);
    }
  }

  destroy(): void {
    this.widgetLayer?.destroy();
    this.adapter.destroy();
  }
}
