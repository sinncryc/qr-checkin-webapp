import Scanner from '../components/Scanner';

/** Check-out station: same screen as check-in, different endpoint and wording. */
export default function CheckoutPage() {
  return <Scanner mode="checkout" />;
}
