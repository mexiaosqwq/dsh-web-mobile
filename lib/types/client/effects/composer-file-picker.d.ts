import type { Context as ClientContext } from '@deepseek-ai/cordis';
/** 两个选项：图片走 image 通配，附件优先走桥。 */
export type FilePickerKind = 'image' | 'file';
/**
 * 选项对应的 accept（空串 = 不改宿主 input 的属性）。
 * @param kind - 用户选择的入口。
 * @returns 要临时写到宿主 input 上的 accept；空串表示不动该属性。
 */
export declare function acceptForKind(kind: FilePickerKind): string;
type PickerTranslate = (key: 'fileUploadImage' | 'fileUploadAttachment') => string;
/** App 侧文件选择桥（DSH-APP/DSHA#101）：缺方法就当作没有桥。 */
export interface DshaPickFileBridge {
    pickFile?: (options: DshaPickFileOptions) => Promise<unknown>;
}
export interface DshaPickFileOptions {
    accept: string[];
    multiple: boolean;
    title: string;
}
export type BridgePickOutcome = 'files' | 'cancelled' | 'fallback';
/**
 * 取出可用的 `pickFile`（绑定好 this）；没有桥或方法不是函数时返回 undefined。
 * @param bridge - `window.DSHA`。
 * @returns 可直接调用的桥方法。
 */
export declare function bridgePickFile(bridge: DshaPickFileBridge | undefined): ((options: DshaPickFileOptions) => Promise<unknown>) | undefined;
/**
 * 桥的返回值 → 可信的 `File` 列表（脏数据一律丢弃）。
 * @param value - 桥的 resolve 值。
 */
export declare function pickResultFiles(value: unknown): File[];
/**
 * 桥的结果分类：用户取消（`null` / `undefined` / 空数组）不回落；抛错或脏数据才回落。
 * @param value - 桥的 resolve 值。
 * @param failed - 桥是否抛错。
 * @returns 分类结果。
 */
export declare function classifyBridgeResult(value: unknown, failed: boolean): BridgePickOutcome;
/**
 * 把桥挑好的文件交给宿主 intake：写进 hidden input 再派发 `change`。
 * @param files - 桥返回的文件。
 * @param input - 发起时捕获的宿主 input；null 时不交接。
 * @returns 是否成功交给宿主（false 时调用方回落 `openHostPicker`）。
 */
export declare function handFilesToHost(files: File[], input: HTMLInputElement | null): boolean;
/**
 * 附件那一路：有 `pickFile` 桥时先走桥，没有或失败就回落宿主 input；
 * resolve 后校验「同一元素 + 仍在文档里 + 同一会话」，对不上就丢弃结果。
 * @param t - 插件 `NS` 命名空间文案。
 * @param readSessionId - 取当前会话 id；缺 sessions 服务时传 undefined。
 */
export declare function openAttachmentPicker(t: PickerTranslate, readSessionId?: () => string | null): Promise<void>;
export interface PickerAnchorBox {
    top: number;
    right: number;
    bottom: number;
    left: number;
}
export interface PickerSize {
    width: number;
    height: number;
}
export interface PickerVisibleBand {
    top: number;
    bottom: number;
    left: number;
    right: number;
}
/**
 * 浮层落位纯核（无 DOM）：锚点上方优先 8px，放不下就翻到下方，最后夹进可见带、取整。
 * @param anchor - 锚点（回形针）盒，layout 视口坐标。
 * @param own - 浮层自身尺寸。
 * @param band - 可见带，layout 视口坐标。
 * @returns 写进 `style.top` / `style.left` 的整像素值。
 */
export declare function computePickerPlacement(anchor: PickerAnchorBox, own: PickerSize, band: PickerVisibleBand): {
    top: number;
    left: number;
};
/**
 * 安装输入框文件入口弹层。按 TOUCH_QUERY 武装（#259 ②：平板 ≥768 原生布局同样没有拖放/hover；落位不依赖手机壳）。
 * @param ctx - client 上下文。
 */
export declare function installComposerFilePicker(ctx: ClientContext): void;
export {};
//# sourceMappingURL=composer-file-picker.d.ts.map