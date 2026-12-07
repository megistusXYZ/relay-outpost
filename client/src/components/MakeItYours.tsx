/**
 * The ways to start a space of your own: name a community, invite a friend,
 * and, with the wider network on, join a public community or follow people.
 *
 * One list, shown wherever someone has nobody yet: the welcome a new account
 * sees (pages/Welcome.tsx) and the People search when there is nobody to
 * suggest and the wider network is off (pages/Search.tsx). That second place
 * used to fill itself with whoever was busiest on the network, which is the
 * opposite of "your space first" (owner, 2026-10-10).
 */
import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { ChevronRight, Compass, UserPlus, Users } from "lucide-react";
import { OttoMark } from "@/components/OttoMark";
import { CreateOutpostDialog } from "@/components/concord/CreateOutpostDialog";

function Start({ icon, title, desc, onClick, testId }: {
  icon: ReactNode; title: string; desc: string; onClick: () => void; testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3.5 px-4 py-3.5 min-h-[64px] text-left transition-colors active:bg-foreground/[0.06] hover:bg-foreground/[0.04] dark:hover:bg-white/[0.03]"
      data-testid={testId}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        <span className="block text-[14px] text-muted-foreground">{desc}</span>
      </span>
      <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0" />
    </button>
  );
}

export function MakeItYours({ widerNetworkOn, idPrefix }: {
  widerNetworkOn: boolean;
  /** Test ids are `<idPrefix>-create-community`, `-invite`, `-communities`, `-follow`. */
  idPrefix: string;
}) {
  const [, navigate] = useLocation();
  const [naming, setNaming] = useState(false);
  const go = (path: string) => () => navigate(path);
  return (
    <>
      <div className="rounded-[20px] border border-border/60 bg-card overflow-hidden divide-y divide-border/40">
        <Start icon={<OttoMark size={22} face={false} />} title="Name your community"
          desc="A private place for your people. You pick who's in it." onClick={() => setNaming(true)} testId={`${idPrefix}-create-community`} />
        <Start icon={<UserPlus className="w-5 h-5" />} title="Invite a friend"
          desc="Chats are better with people you know. Send them a link." onClick={go("/account?invite=1")} testId={`${idPrefix}-invite`} />
        {widerNetworkOn && (
          <>
            <Start icon={<Compass className="w-5 h-5" />} title="Join a community"
              desc="Public communities around shared interests. Drop in and say hello." onClick={go("/outposts")} testId={`${idPrefix}-communities`} />
            <Start icon={<Users className="w-5 h-5" />} title="Follow a few people"
              desc="Fill your feed with people worth hearing from." onClick={go("/discover")} testId={`${idPrefix}-follow`} />
          </>
        )}
      </div>
      {/* Lands in the new community with its invite open (CreateOutpostDialog's own default). */}
      <CreateOutpostDialog open={naming} onOpenChange={setNaming} />
    </>
  );
}
