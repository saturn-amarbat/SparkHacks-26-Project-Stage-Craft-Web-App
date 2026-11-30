"use client";

import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DemoSignInButton } from "@/components/auth/demo-signin-button";
import { LoginForm } from "@/components/auth/login-form";
import { SignupForm } from "@/components/auth/signup-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AuthTabsCardProps {
  defaultTab?: "login" | "signup";
  demoAvailable: boolean;
  redirectTo: string;
}

export function AuthTabsCard({
  defaultTab = "login",
  demoAvailable,
  redirectTo,
}: AuthTabsCardProps) {
  return (
    <div className="bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <Link
          href="/marketplace"
          className="group inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
          Back to Marketplace
        </Link>

        <Card className="border-border shadow-sm">
          <CardHeader className="space-y-1.5 pb-4">
            <CardTitle className="font-heading text-2xl tracking-tight">
              Account Access
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              Sign in to search inventory with the AI assistant, manage rental
              dates, and submit reservation requests.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <Tabs defaultValue={defaultTab} className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="login">Sign In</TabsTrigger>
                <TabsTrigger value="signup">Create Account</TabsTrigger>
              </TabsList>

              <TabsContent value="login">
                <Suspense fallback={null}>
                  <LoginForm />
                </Suspense>
              </TabsContent>

              <TabsContent value="signup">
                <Suspense fallback={null}>
                  <SignupForm />
                </Suspense>
              </TabsContent>
            </Tabs>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <div className="h-px flex-1 bg-border" />
              <span>or explore immediately</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <DemoSignInButton
              demoAvailable={demoAvailable}
              redirectTo={redirectTo}
              variant="outline"
              className="w-full h-10 border-border"
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
