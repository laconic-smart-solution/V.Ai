import { Eye, EyeOff } from 'lucide-react';
import * as React from 'react';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { Input, type InputProps } from './input';

/** A password field with an eye button that shows or hides what was typed. */
export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(
  ({ className, disabled, ...props }, ref) => {
    const { t } = useI18n();
    const [visible, setVisible] = React.useState(false);
    const label = t(visible ? 'login.hidePassword' : 'login.showPassword');
    const Icon = visible ? EyeOff : Eye;
    return (
      <div className="relative">
        <Input
          ref={ref}
          type={visible ? 'text' : 'password'}
          disabled={disabled}
          autoCapitalize="none"
          spellCheck={false}
          // Edge draws its own eye button, which would be a second one.
          className={cn('pr-10 [&::-ms-reveal]:hidden', className)}
          {...props}
        />
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={disabled}
          // Keep the cursor in the field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';
