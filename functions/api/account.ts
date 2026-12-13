import { handleAccount } from "../../api/account";
import { pages } from "../../server/platform";
export const onRequest = pages(handleAccount);
