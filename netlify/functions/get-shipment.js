exports.handler = async function (event) {
  const shptNo = (event.queryStringParameters && event.queryStringParameters.shptNo || '').trim();

  if (!shptNo) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Shipment number is required.' })
    };
  }

  try {
    const {
      BC_TENANT_ID,
      BC_CLIENT_ID,
      BC_CLIENT_SECRET,
      BC_ENVIRONMENT,
      BC_COMPANY_NAME
    } = process.env;

    const tokenUrl = `https://login.microsoftonline.com/${BC_TENANT_ID}/oauth2/v2.0/token`;
    const params = new URLSearchParams({
      client_id: BC_CLIENT_ID,
      client_secret: BC_CLIENT_SECRET,
      scope: 'https://api.businesscentral.dynamics.com/.default',
      grant_type: 'client_credentials'
    });

    const tokenRes = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      return {
        statusCode: 502,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Token generation failed', details: errText })
      };
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData.access_token;

    const encodedCompany = encodeURIComponent(BC_COMPANY_NAME);
    const escapedShptNo = shptNo.replace(/'/g, "''");
    const baseApi = `https://api.businesscentral.dynamics.com/v2.0/${BC_TENANT_ID}/${BC_ENVIRONMENT}/api/s3infotech/qrViewer/v1.0/companies(${encodedCompany})`;

    const headerUrl = `${baseApi}/shipmentHeaders?$filter=shipmentNo eq '${encodeURIComponent(escapedShptNo)}'`;
    const linesUrl = `${baseApi}/shipmentLines?$filter=documentNo eq '${encodeURIComponent(escapedShptNo)}'`;

    const authHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    };

    const [headerRes, linesRes] = await Promise.all([
      fetch(headerUrl, { headers: authHeaders }),
      fetch(linesUrl, { headers: authHeaders })
    ]);

    if (!headerRes.ok || !linesRes.ok) {
      return {
        statusCode: 502,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Failed to fetch shipment data from Business Central.' })
      };
    }

    const headerJson = await headerRes.json();
    const linesJson = await linesRes.json();

    const shipment = headerJson.value && headerJson.value[0];
    if (!shipment) {
      return {
        statusCode: 404,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Shipment ${shptNo} not found.` })
      };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: shipment,
        lines: linesJson.value || []
      })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Server error', details: err.message })
    };
  }
};
