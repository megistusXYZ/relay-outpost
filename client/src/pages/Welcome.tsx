/**
 * The one-time welcome a brand-new account sees after signing up
 * (lib/ia-landing.ts postAuthLandingPath). It exists because the first screen
 * used to be an empty inbox: someone with no contacts saw "No conversations
 * yet" and nothing that said what the app is for or where to begin.
 *
 * Your space first (owner, 2026-10-10): the first act is to MAKE something
 * — name a community, invite a friend. The wider network (public
 * communities, people to follow) stands behind its door until the person
 * opens it; with the wider network on, those two starts are offered too.
 * Seen once per account on this device (lib/welcome.ts); the invite "say hi"
 * card still appears over it for invited arrivals.
 */
import { useEffect } from "react";
import { InviteAcceptCard } from "@/components/InviteAcceptCard";
import { useLocation } from "wouter";
import { MessagesSquare } from "lucide-react";
import { OttoMark } from "@/components/OttoMark";
import { useNostrAuth } from "@/contexts/NostrAuthContext";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { markWelcomed } from "@/lib/welcome";
import { CHATS_PATH } from "@/lib/ia-landing";
import { useWiderNetwork } from "@/lib/network-mode";
import { WiderNetworkDoor } from "@/components/wider-network/WiderNetworkDoor";
import { MakeItYours } from "@/components/MakeItYours";

export default function Welcome() {
  const [, navigate] = useLocation();
  const { pubkey, profile } = useNostrAuth();
  const widerNetworkOn = useWiderNetwork(pubkey);
  useDocumentTitle("Welcome");

  // Seen: the next sign-in lands on Chats as usual.
  useEffect(() => { if (pubkey) markWelcomed(pubkey); }, [pubkey]);

  const name = (profile?.display_name || profile?.name || "").trim();
  const go = (path: string) => () => navigate(path);

  return (
    <div className="mx-auto w-full max-w-lg md:max-w-2xl px-3 sm:px-4 md:px-6 pt-6 md:pt-10 pb-[calc(2rem+env(safe-area-inset-bottom,0px))]" data-testid="welcome-page">
      {/* Otto greets: this is the one screen where the face says hello before anything else. */}
      <OttoMark size={48} className="-ml-1 text-foreground" label="Relay says hello" />
      <h1 className="mt-4 text-[34px] md:text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] [text-wrap:balance]">
        {name ? `Welcome, ${name}.` : "Welcome."}
      </h1>
      <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground max-w-[60ch] [text-wrap:pretty]">
        This is your space: your communities and the people you choose. Private messages and
        group chats are end-to-end encrypted, and your account is yours: no email, and no company can lock you out.
      </p>

      {/* An invited arrival's "Say hi" is the first card, in the flow, so it
          never covers the paragraph above (owner, 2026-10-10). */}
      <div className="mt-6">
        <InviteAcceptCard inline />
      </div>

      <p className="mt-8 mb-2 px-1 text-[14px] font-medium text-muted-foreground">Make it yours</p>
      <MakeItYours widerNetworkOn={widerNetworkOn} idPrefix="welcome" />

      {!widerNetworkOn && (
        <div className="mt-4">
          <WiderNetworkDoor compact testId="wider-network-door-welcome" />
        </div>
      )}

      <button
        type="button"
        onClick={go(CHATS_PATH)}
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full border border-foreground/25 px-5 text-[15px] font-medium text-foreground hover:bg-foreground/[0.06] transition-colors"
        data-testid="welcome-skip"
      >
        <MessagesSquare className="w-4 h-4" /> Take me to my chats
      </button>

    </div>
  );
}
