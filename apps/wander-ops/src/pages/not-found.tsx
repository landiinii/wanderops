import { Link } from "wouter";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background px-4">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 border border-border rounded-full flex items-center justify-center mx-auto mb-6">
          <Compass className="w-6 h-6 text-primary" />
        </div>
        <h1 className="font-serif font-light text-5xl text-foreground mb-2">404</h1>
        <p className="font-sans text-muted-foreground mb-8 text-sm">
          This destination doesn't exist on our map.
        </p>
        <Link href="/" className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-6 py-2.5 rounded-full text-sm font-medium hover:opacity-90 transition-opacity">
          Return Home
        </Link>
      </div>
    </div>
  );
}
