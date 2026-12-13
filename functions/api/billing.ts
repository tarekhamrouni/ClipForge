import { handleBilling } from "../../api/billing";
import { pages } from "../../server/platform";
export const onRequest = pages(handleBilling);
