import { redirect } from 'next/navigation';

export default function LegacyResidentialRedirect() {
  redirect('/buy/flats-apartments');
}
