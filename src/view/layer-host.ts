/**
 * 绘图区图层的公共契约。
 *
 * 三种图层（diagram / chart / form）各自一块 canvas + 一个 ICE 实例，`StageView` 只通过
 * 这个接口显隐、量尺寸、销毁 —— 所以**图层的实现可以按需加载**（见 `chart-host.ts`：
 * 它带着 `ice-chart` + `ice-chart-dsl` 整包，只在第一次需要图表时才进异步 chunk）。
 */
export type StageLayerKind = 'diagram' | 'chart' | 'form';

/** 一层在 DOM 里的宿主。三个实现（diagram / chart / form）都实现这个接口。 */
export interface LayerHost {
  readonly kind: StageLayerKind;
  /** 该层的根元素（`.stage-layer`），显隐就是切它的 `hidden`。 */
  readonly el: HTMLElement;
  /**
   * 该层**看得见的那块卡片**（工艺图没有卡片，所以可选）。
   *
   * 图表层是"层根即卡片"，表单层是"层根整屏透明 + 里面那块 `.stage-form` 才是卡片"——
   * 点「✕」与装指针屏蔽都要落在**卡片**上，落在层根上会跑到屏幕角落（表单那次就是）
   * 或者挡住卡片里面的画布（图表那次就是）。
   */
  readonly cardEl?: HTMLElement;
  fit(width: number, height: number): void;
  destroy(): void;
}

/** 建一个 `.stage-layer` 根。 */
export function layerEl(kind: StageLayerKind): HTMLElement {
  const el = document.createElement('div');
  el.className = 'stage-layer';
  el.dataset.kind = kind;
  el.hidden = true;
  return el;
}
