import {
  noticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import {
  PAPERWORK_TEXTS,
  paperworkText,
} from "moz-src:///browser/components/meliodaspaperwork/PaperworkText.sys.mjs";

const OFFER_ID = "meliodas-paperwork";
const RESULT_ID = "meliodas-paperwork-result";

export function closeOffer(box) {
  const offer = box.getNotificationWithValue(OFFER_ID);
  if (offer) {
    box.removeNotification(offer);
  }
}

function shownTotal({ amount, currency }) {
  if (!amount || !currency) {
    return amount;
  }
  return new Services.intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(Number(amount));
}

function button(id, onPress, isRare = false) {
  return {
    label: paperworkText(id),
    primary: !isRare,
    isRare,
    callback: () => {
      onPress();
      return false;
    },
  };
}

export async function showOffer(box, { fields, onSave, onDecline, onNever }) {
  closeOffer(box);
  const { title } = noticeText(PAPERWORK_TEXTS, "paperwork-offer", {
    kind: fields.kind,
  });
  const detail = [fields.shop, shownTotal(fields)].filter(Boolean).join(" · ");
  const buttons = [button("paperwork-save", onSave)];
  if (onNever) {
    buttons.push(button("paperwork-never", onNever, true));
  }
  await showNotice(box, {
    id: OFFER_ID,
    text: { title, detail },
    priority: box.PRIORITY_INFO_MEDIUM,
    buttons,
    eventCallback: event => {
      if (event === "dismissed") {
        onDecline?.();
      }
    },
  });
}

export async function showResult(box, messageId) {
  await showNotice(box, {
    id: RESULT_ID,
    text: noticeText(PAPERWORK_TEXTS, messageId),
    priority: box.PRIORITY_INFO_MEDIUM,
  });
}
