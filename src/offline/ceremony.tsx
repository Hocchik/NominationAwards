import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CeremonyShow } from "@/app/ceremonia/CeremonyShow";
import { OFFLINE_DATA_ID, type OfflineCeremonyData } from "@/lib/ceremony/offlineFile";

// Entrada del archivo de la ceremonia sin internet. scripts/build-offline-ceremony.mjs
// la empaqueta en public/offline/ceremonia.js, y el panel la mete dentro del
// .html junto con los votos sellados (lib/ceremony/offlineFile.ts).

const raw = document.getElementById(OFFLINE_DATA_ID)?.textContent;
const root = document.getElementById("root");

if (raw && root) {
  const data = JSON.parse(raw) as OfflineCeremonyData;
  createRoot(root).render(
    <StrictMode>
      <CeremonyShow
        offline
        eventName={data.eventName}
        publicKey={data.publicKey}
        showWinnerPercent={data.showWinnerPercent}
        categories={data.categories}
        getBallots={async () => ({ ok: true, ciphertexts: data.ciphertexts })}
      />
    </StrictMode>,
  );
}
