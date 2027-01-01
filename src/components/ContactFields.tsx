import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Briefcase, Building2, Globe, Mail, MapPin, Phone, Smartphone, User } from 'lucide-react';
import type { Contact } from '../lib/contact.ts';
import ClearableField from './ClearableField.tsx';
import { TEXT_BUTTON } from './SuggestionNotice.tsx';

// autoComplete lets the browser fill in the user's own details, the usual case for a card.
const FIELDS = [
  { key: 'name', label: '姓名', Icon: User, placeholder: '必填，例如 王小明', autoComplete: 'name' },
  { key: 'mobile', label: '手機', Icon: Smartphone, placeholder: '0912-345-678', autoComplete: 'mobile tel', inputMode: 'tel' },
  { key: 'email', label: 'Email', Icon: Mail, placeholder: 'name@example.com', autoComplete: 'email', inputMode: 'email' },
  { key: 'company', label: '公司', Icon: Building2, placeholder: '公司或單位名稱', autoComplete: 'organization' },
  { key: 'title', label: '職稱', Icon: Briefcase, placeholder: '例如 業務經理', autoComplete: 'organization-title' },
] as const;

const MORE_FIELDS = [
  { key: 'workPhone', label: '公司電話', Icon: Phone, placeholder: '02-1234-5678 #123', autoComplete: 'work tel', inputMode: 'tel' },
  { key: 'website', label: '網站', Icon: Globe, placeholder: 'example.com', autoComplete: 'url', inputMode: 'url' },
  { key: 'address', label: '地址', Icon: MapPin, placeholder: '台北市信義區…', autoComplete: 'off' },
] as const;

interface ContactFieldsProps {
  contact: Contact;
  onChange: (contact: Contact) => void;
}

export default function ContactFields({ contact, onChange }: ContactFieldsProps) {
  // Never hide a field that has been filled in, because it is part of the code.
  const [showMore, setShowMore] = useState(false);
  if (!showMore && MORE_FIELDS.some(({ key }) => contact[key])) setShowMore(true);

  return (
    <div className="space-y-4">
      {[...FIELDS, ...(showMore ? MORE_FIELDS : [])].map(({ key, Icon, ...field }) => (
        <ClearableField
          key={key}
          id={`contact-${key}`}
          icon={<Icon className="h-5 w-5" aria-hidden="true" />}
          value={contact[key]}
          onChange={(value) => onChange({ ...contact, [key]: value })}
          invalid={false}
          {...field}
        />
      ))}
      {!showMore && (
        <button
          type="button"
          onClick={() => {
            // The button disappears, so move on to the first of the new fields.
            flushSync(() => setShowMore(true));
            document.getElementById(`contact-${MORE_FIELDS[0].key}`)?.focus();
          }}
          className={`text-sm ${TEXT_BUTTON}`}
        >
          更多欄位（公司電話、網站、地址）
        </button>
      )}
    </div>
  );
}
