import {
  addSubscribeFlagToTraits,
  constructProfile,
  getProfileMetadataAndMetadataFields,
  subscribeOrUnsubscribeUserToListV2,
} from './util';

describe('addSubscribeFlagToTraits', () => {
  // The function should add a 'subscribe' property to the 'properties' object if it exists in the input 'traitsInfo'.
  it('should add subscribe property to properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
  });

  // The input 'traitsInfo' object is null.
  it('should create a new traitsInfo object with properties object containing subscribe property when traitsInfo is null', () => {
    // Arrange
    const traitsInfo = null;

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result).toEqual(null);
  });

  // The function should create a new 'properties' object with a 'subscribe' property and assign it to the 'traitsInfo' if 'properties' does not exist in the input 'traitsInfo'.
  it("should create a new 'properties' object with a 'subscribe' property when 'properties' does not exist in traitsInfo", () => {
    // Arrange
    const traitsInfo = {};

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties).toBeDefined();
    expect(result.properties.subscribe).toBe(true);
  });

  // The function should return the modified 'traitsInfo' object with the 'subscribe' property added.
  it('should add subscribe property to properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
  });

  // The input 'traitsInfo' object has an empty 'properties' object.
  it('should add subscribe property to properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {},
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
  });

  // The input 'traitsInfo' object has a 'properties' object with a 'subscribe' property already present.
  it('should add subscribe property to properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
        subscribe: false,
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(false);
  });

  // The function should not modify any other properties of the 'traitsInfo' object.
  it('should not modify any other properties of the traitsInfo object', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
    expect(result.properties.name).toBe('John');
    expect(result.properties.age).toBe(30);
  });

  // The function should handle cases where the input 'traitsInfo' object has nested objects.
  it('should add subscribe property to nested properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
        address: {
          street: '123 Main St',
          city: 'New York',
        },
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
    expect(result.properties.address).toMatchObject({
      street: '123 Main St',
      city: 'New York',
    });
  });

  // The function should handle cases where the input 'traitsInfo' object has properties with null or undefined values.
  it('should add subscribe property to properties object when it exists in traitsInfo', () => {
    // Arrange
    const traitsInfo = {
      properties: {
        name: 'John',
        age: 30,
        address: null,
      },
    };

    // Act
    const result = addSubscribeFlagToTraits(traitsInfo);

    // Assert
    expect(result.properties.subscribe).toBe(true);
  });
});

describe('getProfileMetadataAndMetadataFields', () => {
  // Correctly generates metadata with fields to unset, append, and unappend when all fields are provided
  it('should generate metadata with fields to unset, append, and unappend when all fields are provided', () => {
    const message = {
      integrations: {
        Klaviyo: {
          fieldsToUnset: ['Unset1', 'Unset2'],
          fieldsToAppend: ['appendList1', 'appendList2'],
          fieldsToUnappend: ['unappendList1', 'unappendList2'],
        },
        All: true,
      },
      traits: {
        appendList1: 'New Value 1',
        appendList2: 'New Value 2',
        unappendList1: 'Old Value 1',
        unappendList2: 'Old Value 2',
      },
    };

    jest.mock('../../util', () => ({
      getIntegrationsObj: jest.fn(() => message.integrations.Klaviyo),
      getFieldValueFromMessage: jest.fn(() => message.traits),
      isDefinedAndNotNull: jest.fn((value) => value !== null && value !== undefined),
    }));

    const result = getProfileMetadataAndMetadataFields(message);

    expect(result).toEqual({
      meta: {
        patch_properties: {
          append: {
            appendList1: 'New Value 1',
            appendList2: 'New Value 2',
          },
          unappend: {
            unappendList1: 'Old Value 1',
            unappendList2: 'Old Value 2',
          },
          unset: ['Unset1', 'Unset2'],
        },
      },
      metadataFields: [
        'Unset1',
        'Unset2',
        'appendList1',
        'appendList2',
        'unappendList1',
        'unappendList2',
      ],
    });
  });

  // Handles null or undefined message input gracefully
  it('should return empty metadata and metadataFields when message is null or undefined', () => {
    jest.mock('../../util', () => ({
      getIntegrationsObj: jest.fn(() => null),
      getFieldValueFromMessage: jest.fn(() => ({})),
      isDefinedAndNotNull: jest.fn((value) => value !== null && value !== undefined),
    }));

    let result = getProfileMetadataAndMetadataFields(null);
    expect(result).toEqual({ meta: { patch_properties: {} }, metadataFields: [] });

    result = getProfileMetadataAndMetadataFields(undefined);
    expect(result).toEqual({ meta: { patch_properties: {} }, metadataFields: [] });
  });
});

describe('constructProfile null custom properties', () => {
  const destination = { Config: { enforceEmailAsPrimary: false, flattenProperties: false } };
  const message = {
    type: 'identify',
    userId: 'user-1',
    traits: {
      email: 'user@example.com',
      first_name: null,
      phone: null,
      external_id: null,
      _id: null,
      most_common_store_all_time: null,
      loyalty: null,
      active: false,
      visits: 0,
      nested: { store: null, region: 'East' },
    },
    context: { traits: { loyalty: 'gold', most_common_store_all_time: null } },
  };

  it.each([
    {
      name: 'rETL identify with unflattened properties',
      flattenProperties: false,
      unsetNulls: true,
      properties: {
        active: false,
        visits: 0,
        loyalty: 'gold',
        nested: { store: null, region: 'East' },
      },
      unset: ['most_common_store_all_time'],
    },
    {
      name: 'rETL identify with flattened properties',
      flattenProperties: true,
      unsetNulls: true,
      properties: { active: false, visits: 0, loyalty: 'gold', 'nested.region': 'East' },
      unset: ['most_common_store_all_time', 'nested.store'],
    },
    {
      name: 'event-stream identify',
      flattenProperties: false,
      unsetNulls: false,
      properties: {
        active: false,
        visits: 0,
        loyalty: 'gold',
        nested: { store: null, region: 'East' },
      },
      unset: undefined,
    },
  ])(
    '$name retains only the intended changes',
    ({ flattenProperties, unsetNulls, properties, unset }) => {
      expect(
        constructProfile(message, { Config: { ...destination.Config, flattenProperties } }, true, {
          unsetNullCustomProperties: unsetNulls,
        }),
      ).toEqual({
        data: {
          type: 'profile',
          attributes: { external_id: 'user-1', email: 'user@example.com', properties },
          meta: { patch_properties: unset ? { unset } : {} },
        },
      });
    },
  );

  it('merges nulls with explicit unsets without losing append or unappend', () => {
    expect(
      constructProfile(
        {
          ...message,
          context: { traits: { most_common_store_all_time: null } },
          integrations: {
            Klaviyo: {
              fieldsToUnset: ['loyalty', 'most_common_store_all_time'],
              fieldsToAppend: ['appendList'],
              fieldsToUnappend: ['unappendList'],
            },
          },
          traits: { ...message.traits, appendList: 'new', unappendList: 'old' },
        },
        destination,
        true,
        { unsetNullCustomProperties: true },
      ),
    ).toEqual({
      data: {
        type: 'profile',
        attributes: {
          external_id: 'user-1',
          email: 'user@example.com',
          properties: { active: false, visits: 0, nested: { store: null, region: 'East' } },
        },
        meta: {
          patch_properties: {
            unset: ['loyalty', 'most_common_store_all_time'],
            append: { appendList: 'new' },
            unappend: { unappendList: 'old' },
          },
        },
      },
    });
  });

  it('does not unset the synthetic _id when email is primary', () => {
    expect(
      constructProfile(
        {
          ...message,
          userId: null,
          traits: { email: 'user@example.com', _id: null, store: null },
          context: {},
        },
        { Config: { enforceEmailAsPrimary: true, flattenProperties: false } },
        true,
        { unsetNullCustomProperties: true },
      ),
    ).toEqual({
      data: {
        type: 'profile',
        attributes: { email: 'user@example.com', properties: {} },
        meta: { patch_properties: { unset: ['store'] } },
      },
    });
  });
});

describe('subscribeOrUnsubscribeUserToListV2', () => {
  const destination = {
    Config: {
      apiVersion: 'v3',
      listId: 'dest-list-id',
      consent: ['email', 'sms'],
    },
  };

  it.each([
    {
      name: 'v3 subscribe with both identifiers and consent override',
      operation: 'subscribe',
      traitsConsent: ['email', 'sms'],
      email: 'user@domain.com',
      phone: '+12125550000',
      expectedSubscriptions: {
        email: { marketing: { consent: 'SUBSCRIBED' } },
        sms: { marketing: { consent: 'SUBSCRIBED' } },
      },
    },
    {
      name: 'v3 unsubscribe with both identifiers and consent override',
      operation: 'unsubscribe',
      traitsConsent: ['email', 'sms'],
      email: 'user@domain.com',
      phone: '+12125550000',
      expectedSubscriptions: {
        email: { marketing: { consent: 'UNSUBSCRIBED' } },
        sms: { marketing: { consent: 'UNSUBSCRIBED' } },
      },
    },
  ])(
    'should apply strict channel consent matrix: $name',
    ({ operation, traitsConsent, email, phone, expectedSubscriptions }) => {
      const message = {
        type: 'identify',
        traits: {
          email,
          phone,
        },
      };

      const traitsInfo = {
        properties: {
          listId: 'traits-list-id',
          consent: traitsConsent,
        },
      };

      const result = subscribeOrUnsubscribeUserToListV2(
        message,
        traitsInfo,
        destination,
        operation,
      );

      expect(result).toEqual({
        listId: 'traits-list-id',
        operation,
        profile: [
          {
            type: 'profile',
            attributes: {
              ...(email && { email }),
              ...(phone && { phone_number: phone }),
              ...(expectedSubscriptions && { subscriptions: expectedSubscriptions }),
            },
          },
        ],
      });
    },
  );

  it.each([
    {
      name: 'v3 subscribe with email consent but only phone identifier',
      operation: 'subscribe',
      traitsConsent: ['email'],
      email: undefined,
      phone: '+12125550000',
    },
    {
      name: 'v3 unsubscribe with sms consent but only email identifier',
      operation: 'unsubscribe',
      traitsConsent: ['sms'],
      email: 'user@domain.com',
      phone: undefined,
    },
    {
      name: 'v3 subscribe with empty consent list',
      operation: 'subscribe',
      traitsConsent: [],
      email: 'user@domain.com',
      phone: '+12125550000',
    },
    {
      name: 'v3 unsubscribe with empty consent list',
      operation: 'unsubscribe',
      traitsConsent: [],
      email: 'user@domain.com',
      phone: '+12125550000',
    },
  ])(
    'should throw when v3 subscriptions resolve to empty: $name',
    ({ operation, traitsConsent, email, phone }) => {
      const message = { type: 'identify', traits: { email, phone } };
      const traitsInfo = { properties: { listId: 'traits-list-id', consent: traitsConsent } };

      expect(() =>
        subscribeOrUnsubscribeUserToListV2(message, traitsInfo, destination, operation),
      ).toThrow(
        'No subscriptions could be resolved for v3 API version. Ensure consent channels (email/sms) match the identifiers present in the event',
      );
    },
  );

  it('should preserve v2 unsubscribe behavior without subscriptions in profile attributes', () => {
    const message = {
      type: 'identify',
      traits: {
        email: 'user@domain.com',
        phone: '+12125550000',
      },
    };
    const traitsInfo = {
      properties: {
        listId: 'traits-list-id',
        consent: ['email'],
      },
    };
    const v2Destination = {
      Config: {
        apiVersion: 'v2',
        listId: 'dest-list-id',
        consent: ['email', 'sms'],
      },
    };

    const result = subscribeOrUnsubscribeUserToListV2(
      message,
      traitsInfo,
      v2Destination,
      'unsubscribe',
    );

    expect(result.profile[0]).toEqual({
      type: 'profile',
      attributes: {
        email: 'user@domain.com',
        phone_number: '+12125550000',
      },
    });
  });
});
