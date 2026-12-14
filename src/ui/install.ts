/**
 * Convite para instalar o app no celular, onde o navegador não oferece um aviso confiável.
 *
 * - Android: o Chromium dispara o `beforeinstallprompt` quando o app é instalável. O módulo cancela
 *   a mini-infobar do Chrome (`preventDefault`), mostra o banner próprio e chama o diálogo nativo
 *   pelo `prompt()` do evento guardado.
 * - iPhone e iPad: não há API de instalação. O banner traz a instrução do menu Compartilhar.
 * - Demais plataformas, como o desktop: nada muda, e o Chrome mantém o ícone de instalar na barra
 *   de endereço.
 *
 * "Agora não" (ou a recusa no diálogo nativo) esconde o banner por 7 dias. O botão da barra
 * continua disponível enquanto o app puder ser instalado. Já instalado, nada aparece.
 */

export type InstallPlatform = 'android' | 'ios' | 'other';

/** Chave do localStorage com o instante da última recusa, em milissegundos. */
export const INSTALL_DISMISSED_KEY = 'mdview:install-dismissed';

/** Tempo sem o banner depois de uma recusa. */
export const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

const IOS_DEVICE = /iPhone|iPad|iPod/;
const ANDROID = /Android/;

/** O evento do Chromium, ausente dos tipos do TypeScript. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type NavigatorInfo = Pick<
  Navigator,
  'userAgent' | 'platform' | 'maxTouchPoints'
> & {
  userAgentData?: { platform: string };
  /** Só no iOS: verdadeiro quando a página abriu pelo ícone da tela inicial. */
  standalone?: boolean;
};

export type InstallUi = {
  /** Banner no rodapé. Os filhos com `data-platform` só aparecem na plataforma indicada. */
  banner: HTMLElement;
  /** Chama o diálogo nativo (Android). */
  accept: HTMLButtonElement;
  /** "Agora não" no Android, "Entendi" no iOS. */
  dismiss: HTMLButtonElement;
  /** Botão da barra: instala no Android, abre a instrução (`hint`) no iOS. */
  button: HTMLButtonElement;
  /** Popover com a instrução do iOS. */
  hint: HTMLElement;
};

export function installPlatform(
  nav: NavigatorInfo = navigator,
): InstallPlatform {
  if (
    nav.userAgentData?.platform === 'Android' ||
    ANDROID.test(nav.userAgent)
  ) {
    return 'android';
  }
  if (IOS_DEVICE.test(nav.userAgent)) {
    return 'ios';
  }
  // Desde o iPadOS 13 o Safari do iPad se apresenta como Mac. Nenhum Mac tem tela de toque.
  if (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1) {
    return 'ios';
  }
  return 'other';
}

export function isInstalled(nav: NavigatorInfo = navigator): boolean {
  return (
    nav.standalone === true || matchMedia('(display-mode: standalone)').matches
  );
}

/** Verdadeiro enquanto a última recusa tiver menos de 7 dias. */
export function isDismissed(
  storage: Storage = localStorage,
  now: number = Date.now(),
): boolean {
  const dismissedAt = Number(storage.getItem(INSTALL_DISMISSED_KEY));
  return dismissedAt > 0 && now - dismissedAt < DISMISS_MS;
}

export function rememberDismissal(
  storage: Storage = localStorage,
  now: number = Date.now(),
): void {
  storage.setItem(INSTALL_DISMISSED_KEY, String(now));
}

/**
 * Liga o convite de instalação. A altura do banner visível fica na variável CSS
 * `--install-banner-space` da raiz, para o aviso temporário subir acima dele.
 */
export function setupInstall(
  ui: InstallUi,
  platform: InstallPlatform = installPlatform(),
): void {
  if (platform === 'other' || isInstalled()) {
    return;
  }
  const root = document.documentElement;
  for (const element of ui.banner.querySelectorAll<HTMLElement>(
    '[data-platform]',
  )) {
    element.hidden = element.dataset.platform !== platform;
  }

  const resize =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(() => {
          root.style.setProperty(
            '--install-banner-space',
            `${ui.banner.offsetHeight}px`,
          );
        });

  function showBanner(): void {
    if (isDismissed()) {
      return;
    }
    ui.banner.hidden = false;
    resize?.observe(ui.banner);
  }

  function hideBanner(): void {
    ui.banner.hidden = true;
    resize?.disconnect();
    root.style.removeProperty('--install-banner-space');
  }

  function hideAll(): void {
    hideBanner();
    ui.button.hidden = true;
    ui.hint.hidePopover?.();
  }

  ui.dismiss.addEventListener('click', () => {
    rememberDismissal();
    hideBanner();
  });

  if (platform === 'ios') {
    ui.button.addEventListener('click', () => ui.hint.togglePopover());
    ui.button.hidden = false;
    showBanner();
    return;
  }

  let deferred: BeforeInstallPromptEvent | undefined;

  async function install(): Promise<void> {
    const event = deferred;
    if (!event) {
      return;
    }
    // O evento vale para um único prompt: o Chrome dispara outro na próxima abertura.
    deferred = undefined;
    hideAll();
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'dismissed') {
      rememberDismissal();
    }
  }

  function startInstall(): void {
    install().catch((error: unknown) =>
      console.error('Falha ao abrir a instalação', error),
    );
  }

  ui.accept.addEventListener('click', startInstall);
  ui.button.addEventListener('click', startInstall);

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    ui.button.hidden = false;
    showBanner();
  });

  window.addEventListener('appinstalled', () => {
    deferred = undefined;
    hideAll();
  });
}
