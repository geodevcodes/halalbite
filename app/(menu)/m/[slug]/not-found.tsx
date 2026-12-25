import { MenuNotice } from "@/components/menu/MenuNotice";

export default function NotFound() {
  return (
    <MenuNotice title="No menu here">
      This address may be misspelled, or the restaurant is not showing its menu
      at the moment. Please ask the staff.
    </MenuNotice>
  );
}
