'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CalendarDays, MapPin, Theater, User } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { HoverCard } from '@/components/ui/motion';
import { formatRentalDate } from '@/lib/pricing';
import { toast } from 'sonner';

interface GigProps {
  gig: {
    id: string;
    title: string;
    description: string;
    production_type: string;
    location: string;
    role_name?: string;
    audition_date?: string;
    performance_dates?: string;
    created_at: string;
    profiles?: {
      full_name?: string;
      avatar_url?: string | null;
    };
  };
}

export function GigCard({ gig }: GigProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [applicantName, setApplicantName] = useState('');
  const [inquiryNote, setInquiryNote] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicantName.trim() || !inquiryNote.trim()) {
      toast.error('Please enter your name and a brief note.');
      return;
    }
    setSubmitted(true);
    toast.success('Interest note prepared (preview)', {
      description: `Saved local inquiry note for "${gig.title}".`,
    });
  };

  return (
    <HoverCard className="h-full">
      <Card className="flex flex-col h-full hover:shadow-xl transition-colors transition-shadow duration-300 border-2 border-primary/30 hover:border-primary/60 bg-card">
        <CardHeader className="pb-3">
          <div className="flex justify-between items-start gap-4">
            <div>
              <Badge
                variant="default"
                className="mb-3 font-semibold bg-primary text-primary-foreground border-0"
              >
                {gig.production_type}
              </Badge>
              <h3 className="font-bold text-xl line-clamp-2 text-foreground mb-2">
                {gig.title}
              </h3>
              {gig.role_name && (
                <p className="text-sm font-semibold text-amber-600 dark:text-amber-400 mt-1">
                  Seeking: {gig.role_name}
                </p>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 pb-3">
          <p className="text-foreground/80 text-sm line-clamp-3 mb-4 leading-relaxed">
            {gig.description}
          </p>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span className="text-foreground/90 font-medium">
                {gig.location}
              </span>
            </div>
            {gig.audition_date && (
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <span className="text-foreground/90 font-medium">
                  Audition: {formatRentalDate(gig.audition_date)}
                </span>
              </div>
            )}
            {gig.performance_dates && (
              <div className="flex items-center gap-2">
                <Theater className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <span className="text-foreground/90 font-medium">
                  Run: {gig.performance_dates}
                </span>
              </div>
            )}
          </div>
        </CardContent>

        <CardFooter className="pt-3 border-t-2 border-border bg-muted/50 flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Avatar className="h-7 w-7 ring-2 ring-primary/20 flex-shrink-0">
              <AvatarImage src={gig.profiles?.avatar_url || undefined} />
              <AvatarFallback className="bg-primary/10">
                <User className="h-3.5 w-3.5 text-primary" />
              </AvatarFallback>
            </Avatar>
            <span className="text-xs text-foreground/70 font-medium truncate">
              Posted {formatDistanceToNow(new Date(gig.created_at))} ago
            </span>
          </div>

          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button
                size="sm"
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex-shrink-0"
              >
                View Details &amp; Inquire
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>{gig.title}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Badge>{gig.production_type}</Badge>
                  {gig.role_name && (
                    <Badge variant="outline">Role: {gig.role_name}</Badge>
                  )}
                  <Badge variant="secondary">{gig.location}</Badge>
                </div>

                <p className="text-muted-foreground leading-relaxed">
                  {gig.description}
                </p>

                <div className="rounded-lg border p-3 bg-muted/30 space-y-1 text-xs">
                  {gig.profiles?.full_name && (
                    <p>
                      <span className="font-semibold">Posted by:</span>{' '}
                      {gig.profiles.full_name}
                    </p>
                  )}
                  {gig.audition_date && (
                    <p>
                      <span className="font-semibold">Audition date:</span>{' '}
                      {formatRentalDate(gig.audition_date)}
                    </p>
                  )}
                  {gig.performance_dates && (
                    <p>
                      <span className="font-semibold">Performance dates:</span>{' '}
                      {gig.performance_dates}
                    </p>
                  )}
                </div>

                {submitted ? (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-1">
                    <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Inquiry note recorded (preview)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      This prototype does not yet dispatch external emails to
                      casting directors.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleInquirySubmit} className="space-y-3 pt-2 border-t">
                    <div className="space-y-1.5">
                      <Label htmlFor={`inquiry-name-${gig.id}`}>Your Name</Label>
                      <Input
                        id={`inquiry-name-${gig.id}`}
                        value={applicantName}
                        onChange={(e) => setApplicantName(e.target.value)}
                        placeholder="Alex Rivera"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`inquiry-note-${gig.id}`}>
                        Brief Introduction / Availability
                      </Label>
                      <Input
                        id={`inquiry-note-${gig.id}`}
                        value={inquiryNote}
                        onChange={(e) => setInquiryNote(e.target.value)}
                        placeholder="Stage combat certified, available March–May..."
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full">
                      Send Casting Inquiry (Preview)
                    </Button>
                  </form>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </CardFooter>
      </Card>
    </HoverCard>
  );
}
