import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import AuthLayout from '../components/auth/AuthLayout.jsx';
import PasswordInput from '../components/auth/PasswordInput.jsx';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import { safeReturnTo } from '../lib/returnTo.js';
import { useAuth } from '../context/AuthContext.jsx';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = safeReturnTo(new URLSearchParams(location.search).get('next'));
  const continueToRoom = next?.startsWith('/meeting/');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    try {
      await login(values);
      navigate(next || '/dashboard', { replace: true });
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle={continueToRoom ? "Log in to open the meeting you were invited to" : "Log in to continue to your workspace"}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div>
          <label className="mb-1.5 block text-sm text-text-secondary" htmlFor="email">Email</label>
          <Input type="email" placeholder="you@example.com" {...register('email')} id="email" autoComplete="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} error={!!errors.email} />
          {errors.email && <p id="email-error" className="mt-1 text-xs text-danger">{errors.email.message}</p>}
        </div>

        <div>
          <label className="mb-1.5 block text-sm text-text-secondary" htmlFor="password">Password</label>
          <PasswordInput placeholder="••••••••" {...register('password')} id="password" autoComplete="current-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} error={!!errors.password} />
          {errors.password && <p id="password-error" className="mt-1 text-xs text-danger">{errors.password.message}</p>}
        </div>

        <Button type="submit" className="w-full" isLoading={isSubmitting}>
          Log in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-text-secondary">
        Don't have an account?{' '}
        <Link to={next ? '/register?next=' + encodeURIComponent(next) : '/register'} className="font-medium text-primary hover:text-primary-hover">
          Sign up
        </Link>
      </p>
    </AuthLayout>
  );
}
