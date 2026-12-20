import { Card, Field, inputClass } from "./ui";

type W = Partial<Record<string, string | string[] | boolean | null>>;
const v = (w: W | undefined, k: string) => {
  const x = w?.[k];
  return Array.isArray(x) ? x.join(", ") : typeof x === "string" ? x : "";
};

export const TECHNOLOGIES = ["WordPress", "Shopify", "Next.js", "React", "Wix", "Squarespace", "Webflow", "Drupal", "Joomla", "Magento", "Custom", "Other"];

/** Website registration fields (shared by "Add website" and Settings). */
export function WebsiteFields({ w }: { w?: W }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <h2 className="mb-4 font-semibold">Website</h2>
        <div className="space-y-4">
          <Field label="Website URL"><input name="url" required defaultValue={v(w, "url")} className={inputClass} placeholder="https://www.example.com" /></Field>
          <Field label="Website name"><input name="name" defaultValue={v(w, "name")} maxLength={120} className={inputClass} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Technology">
              <select name="technology" defaultValue={v(w, "technology")} className={inputClass}>
                <option value="">Detect automatically</option>
                {TECHNOLOGIES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="CMS (if different)"><input name="cms" defaultValue={v(w, "cms")} className={inputClass} /></Field>
          </div>
          <Field label="Hosting provider"><input name="hosting_provider" defaultValue={v(w, "hosting_provider")} className={inputClass} placeholder="Vercel, Hostinger, AWS…" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Primary language" hint="Code: en, ar, ur, hi, fr…"><input name="primary_language" defaultValue={v(w, "primary_language") || "en"} className={inputClass} /></Field>
            <Field label="Secondary languages" hint="Comma separated"><input name="secondary_languages" defaultValue={v(w, "secondary_languages")} className={inputClass} placeholder="ar, ur" /></Field>
          </div>
          <Field label="Target keywords" hint="Comma separated or one per line"><textarea name="target_keywords" rows={3} defaultValue={v(w, "target_keywords")} className={inputClass} /></Field>
        </div>
      </Card>
      <Card>
        <h2 className="mb-4 font-semibold">Business</h2>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company / business name"><input name="business_name" defaultValue={v(w, "business_name")} className={inputClass} /></Field>
            <Field label="Business category"><input name="category" defaultValue={v(w, "category")} className={inputClass} placeholder="Restaurant, law firm…" /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Industry"><input name="industry" defaultValue={v(w, "industry")} className={inputClass} /></Field>
            <Field label="Country"><input name="country" defaultValue={v(w, "country")} className={inputClass} placeholder="Qatar" /></Field>
          </div>
          <Field label="Target locations" hint="Cities, regions or countries, comma separated"><input name="target_locations" defaultValue={v(w, "target_locations")} className={inputClass} /></Field>
          <Field label="Main products and services"><textarea name="products_services" rows={3} defaultValue={v(w, "products_services")} className={inputClass} /></Field>
          <Field label="Target customer profile"><textarea name="target_customer" rows={2} defaultValue={v(w, "target_customer")} className={inputClass} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business email"><input name="contact_email" type="email" defaultValue={v(w, "contact_email")} className={inputClass} /></Field>
            <Field label="Business phone"><input name="contact_phone" defaultValue={v(w, "contact_phone")} className={inputClass} /></Field>
          </div>
          <Field label="Business address"><input name="address" defaultValue={v(w, "address")} className={inputClass} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_local_business" defaultChecked={Boolean(w?.is_local_business)} /> Serves customers at a physical location or service area (enables Local SEO checks)</label>
          <Field label="Google Business Profile link (if applicable)" hint="Your public Maps or g.page link. Data from the profile appears only once the Business Profile API is connected.">
            <input name="gbp_profile_url" type="url" placeholder="https://maps.app.goo.gl/…" defaultValue={v(w, "gbp_profile_url")} className={inputClass} />
          </Field>
        </div>
      </Card>
    </div>
  );
}
