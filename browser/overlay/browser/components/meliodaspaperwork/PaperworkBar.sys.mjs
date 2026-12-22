import { paperworkText } from "moz-src:///browser/components/meliodaspaperwork/PaperworkText.sys.mjs";

const OFFER_ID = "meliodas-paperwork";
const RESULT_ID = "meliodas-paperwork-result";

export function closeOffer(box) {
  const offer = box.getNotificationWithValue(OFFER_ID);
  if (offer) {
    box.removeNotification(offer);
  }
}

export async function showOffer(box, { kind, onSave, onDecline, onNever }) {
  closeOffer(box);
  const buttons = [
    {
      label: paperworkText("paperwork-save"),
      primary: true,
      callback: () => {
        onSave();
        return false;
      },
    },
    {
      label: paperworkText("paperwork-not-now"),
      callback: () => {
        onDecline?.();
        return false;
      },
    },
  ];
  if (onNever) {
    buttons.push({
      label: paperworkText("paperwork-never"),
      callback: () => {
        onNever();
        return false;
      },
    });
  }
  await box.appendNotification(
    OFFER_ID,
    {
      label: paperworkText("paperwork-offer", { kind }),
      priority: box.PRIORITY_INFO_MEDIUM,
      eventCallback: event => {
        if (event === "dismissed") {
          onDecline?.();
        }
      },
    },
    buttons
  );
}

export async function showResult(box, messageId) {
  await box.appendNotification(RESULT_ID, {
    label: paperworkText(messageId),
    priority: box.PRIORITY_INFO_MEDIUM,
  });
}
