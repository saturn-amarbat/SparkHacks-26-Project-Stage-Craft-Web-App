'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { signInAsDemoUser } from '@/app/actions/auth';
import { useCartStore } from '@/lib/store/cart-store';
import { toast } from 'sonner';

interface DemoSignInButtonProps {
  demoAvailable: boolean;
  redirectTo?: string;
  className?: string;
  variant?: 'default' | 'outline' | 'secondary';
  onSuccess?: () => void | Promise<void>;
}

export function DemoSignInButton({
  demoAvailable,
  redirectTo = '/marketplace',
  className,
  variant = 'outline',
  onSuccess,
}: DemoSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const { refreshCart } = useCartStore();

  const handleDemoSignIn = async () => {
    if (!demoAvailable || isLoading) return;
    setIsLoading(true);
    try {
      const result = await signInAsDemoUser();
      if (!result.success) {
        toast.error(result.error || 'Demo sign-in unavailable');
        return;
      }
      await refreshCart();
      window.dispatchEvent(new Event('stagecraft:auth-changed'));
      toast.success('Signed in to Demo Account');
      if (onSuccess) {
        await onSuccess();
      } else {
        router.push(redirectTo);
      }
      router.refresh();
    } catch {
      toast.error('Failed to start demo session');
    } finally {
      setIsLoading(false);
    }
  };

  if (!demoAvailable) {
    return (
      <div className="space-y-1.5 text-center">
        <Button
          type="button"
          variant={variant}
          disabled
          className={className}
        >
          <Sparkles className="w-4 h-4 mr-2" />
          Try Demo Account (Unavailable)
        </Button>
        <p className="text-xs text-muted-foreground">
          Demo credentials are not configured in this environment.
        </p>
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant={variant}
      onClick={handleDemoSignIn}
      disabled={isLoading}
      className={className}
    >
      <Sparkles className="w-4 h-4 mr-2 text-violet-700 dark:text-violet-300" />
      {isLoading ? 'Starting Demo...' : 'Try Demo Account'}
    </Button>
  );
}
