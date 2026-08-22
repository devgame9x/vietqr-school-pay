/// <reference types="vite/client" />

// Type tối thiểu cho Google Identity Services (script https://accounts.google.com/gsi/client).
interface Window {
  google?: {
    accounts: {
      id: {
        initialize(config: {
          client_id: string;
          callback: (response: { credential: string }) => void;
          auto_select?: boolean;
          cancel_on_tap_outside?: boolean;
          ux_mode?: 'popup' | 'redirect';
        }): void;
        renderButton(
          parent: HTMLElement,
          options: {
            theme?: 'outline' | 'filled_blue' | 'filled_black';
            size?: 'large' | 'medium' | 'small';
            text?: 'signin_with' | 'continue_with' | 'signup_with';
            shape?: 'rectangular' | 'pill' | 'circle' | 'square';
            logo_alignment?: 'left' | 'center';
            width?: number;
            locale?: string;
          }
        ): void;
        disableAutoSelect(): void;
        prompt(): void;
      };
    };
  };
}
