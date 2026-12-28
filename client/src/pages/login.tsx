// client/src/pages/login.tsx (THE ULTIMATE FINAL FIX)

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useLocation } from "wouter";
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Eye, EyeOff } from 'lucide-react';
import { PhoneOtpAuth } from '@/components/phone-otp-auth';

const loginSchema = z.object({
  username: z.string().min(1, { message: "Phone Number or Email is required." }),
  password: z.string().min(1, { message: "Password is required." }),
});

type LoginFormData = z.infer<typeof loginSchema>;

const Login: React.FC = () => {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  // Most visitors here are new (customers rarely log out), so Sign up comes first.
  const [mode, setMode] = useState<"signup" | "login">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mode") === "login" ? "login" : "signup");
  // Number carried over from the signup form when it is already registered.
  const [loginPhone, setLoginPhone] = useState("");

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    try {
      const response = await apiRequest("POST", "/api/auth/login", data);

      if (!response.ok) {
        const errorData = await response.json();
        // Yeh line "Invalid Credentials" ka error toast me dikhayegi
        throw new Error(errorData.message || "Login failed");
      }

      const responseData = await response.json();
      const loggedInUser = responseData.user;

      if (loggedInUser) {
        toast({ title: "Success", description: "Logged in successfully!" });

        // User ki details ko refresh karo
        await queryClient.invalidateQueries({ queryKey: ['/api/auth/me'] });
        await queryClient.refetchQueries({ queryKey: ['/api/auth/me'] });

        // Aur phir redirect karo
        if (loggedInUser.role === 'admin') {
          setLocation("/admin");
        } else if (loggedInUser.role === 'manager') {
          setLocation("/manager");
        } else if (loggedInUser.isDeliveryPartner) {
          setLocation("/delivery-partner/dashboard");
        } else if (loggedInUser.role === 'provider') {
          setLocation("/provider/dashboard");
        } else {
          setLocation("/");
        }
      } else {
        // Yeh case tabhi aayega jab server se 'user' object na mile
        throw new Error("User data not found in login response.");
      }

    } catch (error: any) {
      // Yeh catch block ab har tarah ke error ko pakdega aur jhootha login nahi hone dega
      console.error("Login error caught:", error);
      toast({
        title: "Login Failed",
        description: error.message || "An unknown error occurred.",
        variant: "destructive",
      });
    }
  };

  const passwordForm = (
    <>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" autoComplete="off">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone Number or Email</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter 10-digit phone or email" autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        placeholder="********"
                        autoComplete="new-password"
                        {...field}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                        <span className="sr-only">{showPassword ? "Hide password" : "Show password"}</span>
                      </Button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {form.formState.isSubmitting ? 'Logging in...' : 'Login'}
            </Button>
          </form>
        </Form>
        <Button type="button" variant="link" className="w-full" onClick={() => setUsePassword(false)}>
          Login with OTP instead
        </Button>
    </>
  );

  const divider = (label: string) => (
    <div className="relative my-2">
      <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
      <div className="relative flex justify-center text-xs uppercase">
        <span className="bg-card px-2 text-muted-foreground">{label}</span>
      </div>
    </div>
  );

  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-theme(spacing.16))] px-4 py-6">
      <div className="w-full max-w-md p-6 sm:p-8 space-y-5 bg-card text-card-foreground rounded-2xl shadow-md">
        {mode === "signup" ? (
          <>
            <div className="text-center space-y-1">
              <p className="text-3xl" aria-hidden>👋</p>
              <h2 className="text-2xl font-extrabold">Sign up</h2>
              <p className="text-sm text-muted-foreground">Create your Shirur Express account with your mobile number</p>
              <p className="text-xs text-muted-foreground">नवीन खाते तयार करा · फक्त मोबाईल नंबर आणि OTP</p>
            </div>
            <PhoneOtpAuth
              mode="signup"
              onSwitchToLogin={(phone) => { setLoginPhone(phone); setUsePassword(false); setMode("login"); }}
            />
            <p className="text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <button
                type="button"
                className="font-extrabold text-primary underline-offset-2 hover:underline"
                onClick={() => { setLoginPhone(""); setMode("login"); }}
                data-testid="button-show-login"
              >
                Login
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="text-center space-y-1">
              <h2 className="text-2xl font-extrabold">Login</h2>
              <p className="text-sm text-muted-foreground">Welcome back! Login with your mobile number</p>
            </div>
            {!usePassword ? (
              <>
                <PhoneOtpAuth key={loginPhone || "login"} mode="login" initialPhone={loginPhone} autoSend={!!loginPhone} />
                <Button type="button" variant="link" className="w-full" onClick={() => setUsePassword(true)}>
                  Login with password instead
                </Button>
              </>
            ) : passwordForm}
            {divider("New here?")}
            <Button
              type="button"
              variant="outline"
              className="w-full h-12 text-base font-bold border-2 border-primary text-primary hover:bg-primary hover:text-primary-foreground"
              onClick={() => { setUsePassword(false); setMode("signup"); }}
            >
              🆕 Create account / Sign up
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default Login;