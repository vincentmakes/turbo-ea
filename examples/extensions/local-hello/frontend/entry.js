// UI half of the local-hello sample extension.
//
// Plain ES module, no build step. Core loads it after sign-in and it must call
// window.TurboEA.register(key, plugin). React, MUI and the API client come from
// window.TurboEA.sdk, so the page shares the host's React instance; never
// bundle your own copy of React.
const { React, mui, api } = window.TurboEA.sdk;
const h = React.createElement;

function HelloPage() {
  const [message, setMessage] = React.useState(null);
  const [error, setError] = React.useState(null);

  React.useEffect(() => {
    let current = true;
    api
      .get("/ext/local-hello/hello")
      .then((res) => current && setMessage(res.message))
      .catch((err) => current && setError(String(err && err.message ? err.message : err)));
    return () => {
      current = false;
    };
  }, []);

  return h(
    mui.Box,
    { sx: { p: 3 } },
    h(mui.Typography, { variant: "h5", gutterBottom: true }, "Hello sample"),
    error
      ? h(mui.Alert, { severity: "error" }, error)
      : h(mui.Typography, null, message ?? "Loading…"),
  );
}

window.TurboEA.register("local-hello", {
  key: "local-hello",
  sdkVersion: "1.48",
  routes: [
    {
      id: "hello",
      path: "/ext/local-hello/hello",
      label: "Hello",
      icon: "waving_hand",
      permission: "ext.local-hello.view",
      component: HelloPage,
    },
  ],
});
