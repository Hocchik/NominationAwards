import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import { prisma } from "@/lib/db";
import { groupPhotoSlots } from "@/lib/event/groupPhotos";
import { ADVANCE_MODE, getAdvanceBlockers } from "@/lib/event/phases";
import { getCurrentEvent, getPhaseContext, getRoomUrl } from "@/lib/event/queries";
import {
  canEditFinalistsCount,
  canEditMaxPrize,
  canEditNominationsClose,
  canEditSchedule,
  canEditStructure,
  canEditVoteRules,
  canEditWinnerPercent,
} from "@/lib/event/rules";
import { CreateEventForm } from "../../_components/CreateEventForm";
import { DangerZone } from "../../_components/DangerZone";
import { EventSettingsForm } from "../../_components/EventSettingsForm";
import { GroupPhotosForm } from "../../_components/GroupPhotosForm";
import { NotaryStatus } from "../../_components/NotaryStatus";
import { OfflineCeremonyDownload } from "../../_components/OfflineCeremonyDownload";
import { PanelLoading } from "../../_components/PanelLoading";
import { PhaseControl } from "../../_components/PhaseControl";
import { RoomShare } from "../../_components/RoomShare";
import { ScheduleForm } from "../../_components/ScheduleForm";
import { SectionCard } from "../../_components/SectionCard";

export const metadata: Metadata = { title: "Evento" };

export default function EventPage() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <EventPanel />
    </Suspense>
  );
}

async function EventPanel() {
  await requireAdmin();
  const event = await getCurrentEvent();

  if (!event) {
    return (
      <SectionCard
        id="crear-evento"
        title="Crea el evento"
        description="Primero el nombre; después podrás agregar categorías, compartir el link de la sala y avanzar las fases."
      >
        <CreateEventForm />
      </SectionCard>
    );
  }

  const [context, roomUrl, savedPhotos] = await Promise.all([
    getPhaseContext(event),
    getRoomUrl(),
    prisma.groupPhoto.findMany({ where: { eventId: event.id }, select: { slot: true, photoUrl: true, caption: true } }),
  ]);
  const groupPhotos = groupPhotoSlots(savedPhotos).map((p, slot) => ({ slot, ...p }));
  const blockers = ADVANCE_MODE[event.phase] === "button" ? getAdvanceBlockers(context) : [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-sm text-ink-soft">Evento</p>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{event.name}</h1>
      </div>

      <SectionCard id="fase" title="Fase del evento">
        <PhaseControl phase={event.phase} blockers={blockers} opensAt={event.nominationsOpenAt?.toISOString() ?? null}
          votingOpensAt={event.votingOpensAt?.toISOString() ?? null}
        />
      </SectionCard>

      <SectionCard id="notario" title="Notario">
        <NotaryStatus event={event} />
      </SectionCard>

      <SectionCard id="sala" title="Link de la sala">
        <RoomShare url={roomUrl} />
      </SectionCard>

      <SectionCard id="datos" title="Datos del evento">
        <EventSettingsForm
          values={{
            name: event.name,
            capacity: event.capacity,
            maxPrizeCategories: event.maxPrizeCategories,
            showWinnerPercent: event.showWinnerPercent,
            allowNominationSkip: event.allowNominationSkip,
          }}
          editable={{
            structure: canEditStructure(event.phase),
            finalists: canEditFinalistsCount(event.phase),
            maxPrize: canEditMaxPrize(event.phase),
            winnerPercent: canEditWinnerPercent(event.phase),
            voteRules: canEditVoteRules(event.phase),
          }}
        />
      </SectionCard>

      <SectionCard id="fotos" title="Fotos grupales">
        <GroupPhotosForm photos={groupPhotos} />
      </SectionCard>

      <SectionCard id="horario" title="Horarios">
        <ScheduleForm
          nominationsOpenAt={event.nominationsOpenAt?.toISOString() ?? null}
          nominationsOpenEditable={event.phase === "SETUP"}
          nominationsCloseAt={event.nominationsCloseAt?.toISOString() ?? null}
          opensAt={event.votingOpensAt?.toISOString() ?? null}
          closesAt={event.votingClosesAt?.toISOString() ?? null}
          editable={canEditSchedule(event.phase)}
          nominationsCloseEditable={canEditNominationsClose(event.phase)}
        />
      </SectionCard>

      <SectionCard id="ceremonia-sin-internet" title="Ceremonia sin internet">
        <OfflineCeremonyDownload available={event.phase === "VOTING_CLOSED" || event.phase === "CEREMONY"} />
      </SectionCard>

      <SectionCard id="volver-a-empezar" title="Volver a empezar" description="Para repetir el evento o hacer uno nuevo. Las papeletas se borran sin abrirse.">
        <DangerZone />
      </SectionCard>
    </div>
  );
}
