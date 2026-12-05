/**
 * Minimal ambient typings for the parts of Bootstrap 5.3 that are driven
 * programmatically (the package ships no TypeScript declarations of its
 * own). This is the app-wide shared shim — append further components here
 * instead of declaring the module a second time elsewhere.
 */
declare module "bootstrap" {
  export interface ModalOptions {
    /** "static" keeps the modal open when its backdrop is clicked. */
    backdrop?: boolean | "static"
    /** put the focus on the modal when initialized. */
    focus?: boolean
    /** close the modal when the escape key is pressed. */
    keyboard?: boolean
  }

  export class Modal {
    constructor(element: Element, options?: Partial<ModalOptions>)
    show(): void
    hide(): void
    dispose(): void
    static getInstance(element: Element): Modal | null
    static getOrCreateInstance(element: Element, options?: Partial<ModalOptions>): Modal
  }

  export class Tab {
    constructor(element: Element)
    show(): void
    dispose(): void
    static getInstance(element: Element): Tab | null
    static getOrCreateInstance(element: Element): Tab
  }

  export class Collapse {
    constructor(element: Element, options?: Record<string, unknown>)
    toggle(): void
    show(): void
    hide(): void
    dispose(): void
    static getInstance(element: Element): Collapse | null
    static getOrCreateInstance(element: Element, options?: Record<string, unknown>): Collapse
  }
}
