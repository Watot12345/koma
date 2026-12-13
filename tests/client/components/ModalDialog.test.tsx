import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalDialog } from '../../../src/client/components/ModalDialog';

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;
const originalClosedByDescriptor = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'closedBy',
);

let showModalSpy: ReturnType<typeof vi.fn>;
let closeSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  showModalSpy = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  closeSpy = vi.fn(function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  });

  HTMLDialogElement.prototype.showModal = showModalSpy;
  HTMLDialogElement.prototype.close = closeSpy;
  delete (HTMLDialogElement.prototype as unknown as Record<string, unknown>)
    .closedBy;
});

afterEach(() => {
  cleanup();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
  if (originalClosedByDescriptor) {
    Object.defineProperty(
      HTMLDialogElement.prototype,
      'closedBy',
      originalClosedByDescriptor,
    );
  } else {
    delete (HTMLDialogElement.prototype as unknown as Record<string, unknown>)
      .closedBy;
  }
  vi.restoreAllMocks();
});

describe('ModalDialog', () => {
  it('renders native <dialog closedby="any"> with aria-labelledby and opens via showModal()', () => {
    const onClose = vi.fn();
    const { container } = render(
      <ModalDialog open={true} onClose={onClose} title="Reader Settings">
        <p>Settings content</p>
      </ModalDialog>,
    );

    const dialog = container.querySelector('dialog');
    expect(dialog).not.toBeNull();
    expect(dialog).toHaveAttribute('closedby', 'any');

    const labelledBy = dialog?.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    const heading = document.getElementById(labelledBy!);
    expect(heading).toHaveTextContent('Reader Settings');

    expect(showModalSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Settings content')).toBeInTheDocument();
  });

  it('renders an explicit Close button that closes the dialog and invokes onClose', () => {
    const onClose = vi.fn();
    render(
      <ModalDialog open={true} onClose={onClose} title="Reader Settings">
        <p>Settings content</p>
      </ModalDialog>,
    );

    const closeButton = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeButton);

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop click outside getBoundingClientRect() and ignores inside clicks when closedBy is unsupported', () => {
    const onClose = vi.fn();
    const { container } = render(
      <ModalDialog open={true} onClose={onClose} title="Reader Settings">
        <p>Settings content</p>
      </ModalDialog>,
    );

    const dialog = container.querySelector('dialog')!;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 500,
      top: 100,
      bottom: 400,
      width: 400,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    // Click inside dialog bounds -> must NOT close
    fireEvent.click(dialog, { clientX: 250, clientY: 250 });
    expect(onClose).not.toHaveBeenCalled();

    // Click outside dialog bounds -> MUST close
    fireEvent.click(dialog, { clientX: 50, clientY: 250 });
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not attach backdrop click fallback when closedBy is natively supported', () => {
    Object.defineProperty(HTMLDialogElement.prototype, 'closedBy', {
      configurable: true,
      writable: true,
      value: 'any',
    });

    const onClose = vi.fn();
    const { container } = render(
      <ModalDialog open={true} onClose={onClose} title="Reader Settings">
        <p>Settings content</p>
      </ModalDialog>,
    );

    const dialog = container.querySelector('dialog')!;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 500,
      top: 100,
      bottom: 400,
      width: 400,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    fireEvent.click(dialog, { clientX: 10, clientY: 10 });
    expect(closeSpy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
