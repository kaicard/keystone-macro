import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function FooterCareers() {
  return (
    <section aria-labelledby="footer-careers" className="mt-8 flex flex-col gap-4 border-t border-border/30 pt-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 id="footer-careers" className="text-xs font-medium text-foreground/80">Careers &amp; Contributing</h2>
        <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
          Curious about a topic you’d like to research or write about? Students, career changers and people from any background are welcome. Tell me what interests you and what you’d like to learn. I’m always happy to help people get experience where I can.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3 text-xs font-medium text-primary">
        <Link to="/Contact?type=early-careers" className="inline-flex items-center gap-1.5 hover:underline">
          Send a message <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <a href="mailto:hello@keystonemacro.com?subject=Careers%20and%20Contributing" className="hover:underline">Send an email</a>
      </div>
    </section>
  );
}