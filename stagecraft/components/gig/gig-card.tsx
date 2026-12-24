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
import { Textarea } from '@/components/ui/textarea';
import { CalendarDays, MapPin, Theater, User, DollarSign } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { formatRentalDate } from '@/lib/pricing';
import { toast } from 'sonner';

interface GigProps {
  gig: {
    id: string;
    title: string;
    description: string;
    production_type: string;
    location: string;
    role_name?: string | null;
    audition_date?: string | null;
    performance_dates?: string | null;
    compensation?: string | null;
    created_at: string;
    profiles?: {
      full_name?: string | null;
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
    <Card className="sc-card-lift flex flex-col h-full border border-border bg-card hover:shadow-md hover:border-foreground/25">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2 mb-2.5">
          <Badge variant="secondary" className="font-medium">
            {gig.production_type}
          </Badge>
          {gig.compensation && (
            <Badge
              variant="outline"
              className="gap-1 font-medium text-emerald-700 border-emerald-600/30"
            >
              <DollarSign className="h-3 w-3" />
              {gig.compensation}
            </Badge>
          )}
        </div>
        <h3 className="font-bold text-lg sm:text-xl leading-snug line-clamp-2 text-foreground">
          {gig.title}
        </h3>
        {gig.role_name && (
          <p className="text-sm font-medium text-violet-700 mt-1">
            Seeking: {gig.role_name}
          </p>
        )}
      </CardHeader>

      <CardContent className="flex-1 pb-4 space-y-4">
        <p className="text-muted-foreground text-sm line-clamp-3 leading-relaxed">
          {gig.description}
        </p>

        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-foreground font-medium">{gig.location}</span>
          </div>
          {gig.audition_date && (
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-foreground">
                Audition: {formatRentalDate(gig.audition_date)}
              </span>
            </div>
          )}
          {gig.performance_dates && (
            <div className="flex items-center gap-2">
              <Theater className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-foreground">
                Run: {gig.performance_dates}
              </span>
            </div>
          )}
        </div>
      </CardContent>

      <CardFooter className="mt-auto pt-3 border-t border-border bg-muted/30 flex flex-col items-stretch gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar className="h-6 w-6 border border-border shrink-0">
            <AvatarImage src={gig.profiles?.avatar_url || undefined} />
            <AvatarFallback className="bg-secondary">
              <User className="h-3 w-3 text-muted-foreground" />
            </AvatarFallback>
          </Avatar>
          <span className="text-xs text-muted-foreground">
            Posted {formatDistanceToNow(new Date(gig.created_at))} ago
          </span>
        </div>

        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="w-full font-medium">
              Details
            </Button>
          </DialogTrigger>
          <DialogContent data-lenis-prevent className="max-h-[85dvh] overflow-y-auto sm:max-w-[520px]">
            <DialogHeader className="text-left">
              <DialogTitle className="font-heading text-xl">
                {gig.title}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pb-2 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{gig.production_type}</Badge>
                {gig.role_name && (
                  <Badge variant="outline">Role: {gig.role_name}</Badge>
                )}
                <Badge variant="outline">{gig.location}</Badge>
                {gig.compensation && (
                  <Badge variant="outline">{gig.compensation}</Badge>
                )}
              </div>

              <p className="text-muted-foreground leading-relaxed">
                {gig.description}
              </p>

              <div className="rounded-lg border border-border p-3 bg-muted/30 space-y-1 text-xs">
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
                <div className="rounded-lg border border-emerald-600/30 bg-emerald-50 p-4 space-y-1">
                  <p className="font-semibold text-emerald-800">
                    Inquiry recorded
                  </p>
                  <p className="text-xs text-emerald-900/80">
                    Your note was saved for this session. Direct email dispatch
                    to casting directors is not connected.
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={handleInquirySubmit}
                  className="space-y-3 pt-3 border-t border-border"
                >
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
                    <Textarea
                      id={`inquiry-note-${gig.id}`}
                      value={inquiryNote}
                      onChange={(e) => setInquiryNote(e.target.value)}
                      placeholder="Stage combat certified, available for rehearsals and full run..."
                      rows={3}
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
  );
}
