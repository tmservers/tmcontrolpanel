import FormElement from "@/components/form/form-element";

export default function CredentialFields() {
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <FormElement
        name="dediLogin"
        label="Server login"
        placeholder="Enter server login"
        rootClassName="max-w-full"
        isRequired
      />

      <FormElement
        name="dediPassword"
        label="Server password"
        placeholder="Enter server password"
        type="password"
        rootClassName="max-w-full"
        isRequired
      />

      <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
        Create one on the{" "}
        <a
          href="https://www.trackmania.com/player/dedicated-servers"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary-text underline underline-offset-4"
        >
          Trackmania dedicated servers page
        </a>
        .
      </p>

      <FormElement
        name="roomPassword"
        label="Room password"
        placeholder="Leave empty for a public server"
        rootClassName="max-w-full sm:col-span-2"
      />
    </div>
  );
}
